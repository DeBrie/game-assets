@tool
extends Node
## Saved on the placed instance. At play time Godot chooses a mesh per viewport.
## Keep file names so a missing optional GLB doesn't prevent the scene loading.

@export var levels := PackedStringArray()
@export var distances := PackedFloat32Array()  # empty for automatic
@export_range(0.01, 0.25, 0.01) var hysteresis := 0.05

var _made: Array[MeshInstance3D] = []


static func paths(original: String, assets: Dictionary) -> PackedStringArray:
	var result := PackedStringArray()
	var file := original.trim_prefix("res://")
	if not file.ends_with(".glb"):
		return result
	for entry: Dictionary in assets.values():
		if entry.get("kind") != "model" or file not in entry.get("files", {}) or not entry.has("lod"):
			continue
		for record: Dictionary in [entry.lod] + entry.get("additional_lods", []):
			var expected := "%s.lod%d.glb" % [file.get_basename(), result.size() + 1]
			if record.get("path") != expected or expected not in entry.files:
				return PackedStringArray()
			result.append("res://" + expected)
		break
	return result


static func _manual(part: MeshInstance3D) -> bool:
	var parent: Node = part
	while parent is Node3D:
		if not parent.visibility_parent.is_empty():
			return true
		parent = parent.get_parent()
	if part.visibility_range_begin or part.visibility_range_end or part.lod_bias != 1.0:
		return true
	for surface in part.mesh.get_surface_count():
		if RenderingServer.mesh_get_surface(part.mesh.get_rid(), surface).has("lods"):
			return true
	return false


static func _same_skin(a: Skin, b: Skin) -> bool:
	if not a or not b:
		return a == b
	if a.get_bind_count() != b.get_bind_count():
		return false
	for i in a.get_bind_count():
		if a.get_bind_name(i) != b.get_bind_name(i) or a.get_bind_bone(i) != b.get_bind_bone(i) or not a.get_bind_pose(i).is_equal_approx(b.get_bind_pose(i)):
			return false
	return true


## Check every part of every level before connecting even one visibility dependency.
static func prepare(model: Node3D, files: PackedStringArray) -> Dictionary:
	if files.is_empty():
		return {"error": "Select an original GLB with copies from asset_lod."}
	# Older renderers don't report imported index LODs through mesh_get_surface.
	if Engine.is_editor_hint():
		for file: String in [model.scene_file_path] + Array(files):
			var settings := ConfigFile.new()
			if file.ends_with(".glb") and settings.load(file + ".import") == OK and settings.get_value("params", "meshes/generate_lods", false):
				return {"error": "Godot generates LODs on import. To use the copies instead, turn off Generate LODs on all the GLBs and reimport."}
	var parts := {}
	var bounds: Variant = null
	for part: MeshInstance3D in model.find_children("*", "MeshInstance3D"):
		if part.owner != model:  # e.g. a weapon added by the game
			continue
		if not part.mesh or _manual(part):
			return {"error": "Keep the existing LODs or visibility settings. To use the copies instead, turn off Generate LODs on all the GLBs and reimport."}
		if part.skin and not part.get_node_or_null(part.skeleton) is Skeleton3D:
			return {"error": "Missing skeleton for %s." % part.name}
		parts[model.get_path_to(part)] = []
		var box := part.global_transform * part.get_aabb()
		bounds = box if bounds == null else bounds.merge(box)
	if not parts:
		return {"error": "No imported meshes were found on this instance."}
	for file in files:
		if not ResourceLoader.exists(file, "PackedScene"):
			return {"error": "Missing LOD %s. Restore or regenerate it and let Godot import it." % file}
		var scene := load(file) as PackedScene
		if not scene:
			return {"error": "Could not read " + file}
		var copy := scene.instantiate()
		if not copy:
			return {"error": "Could not instantiate " + file}
		for path: NodePath in parts:
			var part: MeshInstance3D = model.get_node(path)
			var other := copy.get_node_or_null(path) as MeshInstance3D
			if not other or not other.mesh or other.mesh.get_surface_count() != part.mesh.get_surface_count() or not _same_skin(part.skin, other.skin):
				copy.free()
				return {"error": "%s doesn't match the original meshes and skin." % file}
			if _manual(other):
				copy.free()
				return {"error": "Keep the existing LODs on %s or turn off Generate LODs and reimport." % file}
			parts[path].append(other.mesh)
		copy.free()  # never add its animation players, skeletons or physics to the scene
	return {"parts": parts, "size": bounds.size[bounds.size.max_axis_index()]}


func thresholds(size: float) -> PackedFloat32Array:
	var result := PackedFloat32Array()
	if not (0 < hysteresis and hysteresis < 1) or (distances and distances.size() != levels.size()):
		return result
	for i in levels.size():
		# About 18%, 9%, ... of the screen at 70 degrees vertical field of view.
		var at := distances[i] if distances else size * 4.0 * pow(2.0, i)
		if not is_finite(at) or at <= 0 or (i and at <= result[i - 1]):
			return PackedFloat32Array()
		result.append(at)
	return result


func _ready() -> void:
	if not Engine.is_editor_hint() and get_parent() is Node3D:
		apply()


func apply() -> void:
	if _made:
		return
	var model := get_parent() as Node3D
	for child in model.get_children():
		if child == self:
			break
		if child.get_script() == get_script():
			return
	var plan := prepare(model, levels)
	if "error" in plan:
		push_warning(plan.error)
		return
	var cuts := thresholds(plan.size)
	if cuts.is_empty():
		push_warning("Give one increasing distance per LOD, or clear Distances for automatic switching.")
		return
	for path: NodePath in plan.parts:
		var original: MeshInstance3D = model.get_node(path)
		var previous := original
		for i in cuts.size():
			var lighter := MeshInstance3D.new()
			lighter.mesh = plan.parts[path][i]
			lighter.skin = original.skin
			lighter.layers = original.layers
			lighter.cast_shadow = original.cast_shadow
			lighter.material_override = original.material_override
			lighter.material_overlay = original.material_overlay
			for surface in original.mesh.get_surface_count():
				lighter.set_surface_override_material(surface, original.get_surface_override_material(surface))
			lighter.visibility_range_begin = cuts[i]
			lighter.visibility_range_begin_margin = cuts[i] * hysteresis
			original.add_child(lighter, false, Node.INTERNAL_MODE_BACK)
			if original.skin:
				lighter.skeleton = lighter.get_path_to(original.get_node(original.skeleton))
			# One decision per boundary. Setting visibility_parent on the node itself
			# would also hide its children, including this mesh and any attachments.
			RenderingServer.instance_set_visibility_parent(previous.get_instance(), lighter.get_instance())
			previous = lighter
			_made.append(lighter)


func _exit_tree() -> void:
	for part in _made:
		if is_instance_valid(part) and part.get_parent() is MeshInstance3D:
			RenderingServer.instance_set_visibility_parent(part.get_parent().get_instance(), RID())
			part.queue_free()
	_made.clear()
	request_ready()
