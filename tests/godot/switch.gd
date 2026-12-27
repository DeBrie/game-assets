@tool
extends SceneTree
## The editor check runs the setup tests headless. Run --script switch.gd with
## a renderer as well to check which mesh Godot actually draws at each distance.

const LOD := preload("res://addons/game_assets/lod.gd")


static func _model(animated: bool, color: Color) -> Node3D:
	var model := Node3D.new()
	model.name = "Model"
	var body := MeshInstance3D.new()
	body.name = "Body"
	model.add_child(body)
	body.owner = model
	var arrays := []
	arrays.resize(Mesh.ARRAY_MAX)
	arrays[Mesh.ARRAY_VERTEX] = PackedVector3Array([Vector3(-1, -1, 0), Vector3(0, 1, 0), Vector3(1, -1, 0)])
	if animated:
		var rig := Skeleton3D.new()
		rig.name = "Rig"
		model.add_child(rig)
		rig.owner = model
		rig.add_bone("hip")
		body.skeleton = ^"../Rig"
		body.skin = Skin.new()
		body.skin.add_bind(0, Transform3D.IDENTITY)
		arrays[Mesh.ARRAY_BONES] = PackedInt32Array([0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0])
		arrays[Mesh.ARRAY_WEIGHTS] = PackedFloat32Array([1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0])
		var player := AnimationPlayer.new()
		player.name = "Player"
		model.add_child(player)
		player.owner = model
		var animation := Animation.new()
		var track := animation.add_track(Animation.TYPE_POSITION_3D)
		animation.track_set_path(track, ^"Rig:hip")
		animation.position_track_insert_key(track, 0, Vector3.ZERO)
		animation.position_track_insert_key(track, 1, Vector3.RIGHT * 0.1)
		var library := AnimationLibrary.new()
		library.add_animation("walk", animation)
		player.add_animation_library("", library)
	body.mesh = ArrayMesh.new()
	body.mesh.add_surface_from_arrays(Mesh.PRIMITIVE_TRIANGLES, arrays)
	var paint := StandardMaterial3D.new()
	paint.albedo_color = color
	paint.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	body.mesh.surface_set_material(0, paint)
	var collider := StaticBody3D.new()
	model.add_child(collider)
	collider.owner = model
	return model


static func _fixture(parent: Node, animated: bool) -> Node3D:
	var model := _model(animated, Color.RED)
	var lod := LOD.new()
	lod.name = "Config"
	model.add_child(lod)
	for i in 2:
		var copy := _model(animated, [Color.GREEN, Color.BLUE][i])
		var scene := PackedScene.new()
		scene.pack(copy)
		copy.free()
		var path := "user://test-%s-%d.tscn" % [animated, i]
		ResourceSaver.save(scene, path)
		lod.levels.append(path)
	lod.distances = PackedFloat32Array([5, 10])
	parent.add_child(model)
	if Engine.is_editor_hint():
		lod.apply()
	return model


static func check(parent: Node) -> bool:
	var assets := {"hero": {"kind": "model", "files": {"a.glb": "", "a.lod1.glb": "", "a.lod2.glb": ""},
		"lod": {"path": "a.lod1.glb"}, "additional_lods": [{"path": "a.lod2.glb"}]}}
	if LOD.paths("res://a.glb", assets) != PackedStringArray(["res://a.lod1.glb", "res://a.lod2.glb"]) or LOD.paths("res://a.lod1.glb", assets):
		return false
	for animated in [false, true]:
		var model := _fixture(parent, animated)
		var config := model.get_node("Config")
		var body := model.get_node("Body")
		var ok := body.get_child_count() == 0 and body.get_child_count(true) == 2 and model.find_children("*", "StaticBody3D", true, false).size() == 1
		if ok:
			var first: MeshInstance3D = body.get_child(0, true)
			ok = first.visibility_range_begin == 5 and first.visibility_range_begin_margin == 0.25 and body.get_child(1, true).visibility_range_begin == 10
			if animated:
				ok = ok and first.skin == body.skin and first.get_node(first.skeleton) == model.get_node("Rig") and model.find_children("*", "AnimationPlayer", true, false).size() == 1
		config.distances = PackedFloat32Array()
		ok = ok and config.thresholds(2.0) == PackedFloat32Array([8, 16])
		config.distances = PackedFloat32Array([5, 3])
		ok = ok and config.thresholds(2.0).is_empty()
		ok = ok and "error" in LOD.prepare(model, PackedStringArray(["res://missing.glb"]))
		body.visibility_range_end = 12
		ok = ok and "error" in LOD.prepare(model, config.levels) and body.visibility_range_end == 12
		# Keep the mesh resources alive through teardown in Godot 4.2's dummy renderer.
		var meshes := [body.mesh]
		for part in body.get_children(true):
			meshes.append(part.mesh)
		config.free()
		model.free()
		meshes.clear()
		if not ok:
			return false
	return true


func _initialize() -> void:
	_render.call_deferred()


func _render() -> void:
	var camera := Camera3D.new()
	root.add_child(camera)
	for animated in [false, true]:
		var model := _fixture(root, animated)
		if animated:
			model.get_node("Player").play("walk")
		var distances := [3, 5.1, 7, 4.9, 12, 9.8, 7, 3]
		var expected := [0, 0, 1, 1, 2, 2, 1, 0]
		for i in distances.size():
			camera.position.z = distances[i]
			for frame in 3:
				await RenderingServer.frame_post_draw
			var image := root.get_texture().get_image()
			var color := image.get_pixelv(image.get_size() / 2)
			if color[expected[i]] < 0.9 or (animated and model.get_node("Rig").get_bone_pose_position(0).x <= 0):
				print("Wrong mesh or pose at ", distances[i], " m: ", color)
				quit(1)
				return
		print("Animated" if animated else "Static", " LODs ", expected)
		model.free()
	quit()
