"""Run from the root of the local #315 checkout, using the project's dev environment."""
import asyncio
import hashlib
import json
import sys
import tempfile
from pathlib import Path
from mcp import ClientSession, StdioServerParameters
from mcp.client.stdio import stdio_client

repo = Path.cwd()
sys.path[:0] = [str(repo), str(repo / "tests")]
from game_assets import project, glb
from test_offline import _shared_transform_grid
from test_texture_memory import picture

saved = Path(__file__).resolve().parent

def hashes(game):
    return {p.relative_to(game).as_posix(): hashlib.sha256(p.read_bytes()).hexdigest()
            for p in sorted(game.rglob("*")) if p.is_file()}

def build(game, size):
    project.set_style(game, {"engine":"web", "look":"lowpoly", "view":"3d"})
    for look in ["summer", "winter"]:
        project.set_option(game, look, {})
    def put(slot, kind, files):
        entry = dict(status="final", title=slot, author="Fixture", license="CC0", source="Synthetic test")
        project._place(game, project.load(game), slot, kind, files, entry)
    put("castle-wall", "texture", {"color.jpg":picture(size,size,"JPEG"), "normal.png":picture(2048,1024)})
    def model(n):
        doc, blob = glb.split(_shared_transform_grid(n))
        doc["images"][0]["name"] = "Stone"
        return glb.rebuilt(doc,blob,{0:(picture(1024,512),"image/png")})
    put("gate", "model", {"model.glb":model(16)})
    data=project.load(game)
    slot=data["assets"]["gate"]
    lod="public/assets/models/gate.lod1.glb"
    (game/lod).write_bytes(model(8))
    slot["files"][lod]=project.sha(game/lod)
    slot["lod"]={"path":lod,"original_triangles":512,"triangles":128,"ratio":0.25}
    project.save(game,data)
    put("flag","sprite",{"art.webp":picture(512,512,"WEBP")})
    put("summer/tile","texture",{"tile.png":picture(7,3)})
    put("winter/tile","texture",{"tile.png":picture(1,9)})
    put("broken","sprite",{"broken.png":b"invalid test file"})

async def check(source, game, baseline=False):
    params=StdioServerParameters(command=sys.executable,args=["server.py"],cwd=str(source),
                                 env={"GAME_ASSETS_HOME":str(game.parent / "home")})
    async with stdio_client(params) as (r,w), ClientSession(r,w) as client:
        await client.initialize()
        tool=next(t for t in (await client.list_tools()).tools if t.name=="asset_audit")
        assert ("textures" in tool.input_schema["properties"]) != baseline
        result={}
        for name,options in [("default",{}),("short",{"short":True})]:
            for enabled in ([False] if baseline else [False,True]):
                args={"project":str(game),**options}
                if enabled: args["textures"]=True
                response=await client.call_tool("asset_audit",args)
                assert not response.is_error, response
                result[name+("-textures" if enabled else "")]=response.content[0].text
        return result

async def run():
    with tempfile.TemporaryDirectory() as tmp:
        all_results={}
        for side in [4096,2048]:
            game=Path(tmp).resolve()/str(side)
            game.mkdir()
            build(game,side)
            before=hashes(game)
            result=await check(repo,game)
            baseline={}
            if len(sys.argv)>1:
                baseline=await check(Path(sys.argv[1]).resolve(),game,True)
                assert all(result[key]==value for key,value in baseline.items())
            after=hashes(game)
            assert before==after
            text=result["default-textures"]
            assert "4 unique" in text and "1 unknown" in text and text.count("Possible duplicate")==1
            assert "image 0 Stone (baseColor, emissive)" in text and "gate.lod1.glb" in text
            assert "look summer: 1 unique, 84 B base, 100 B with mipmaps" in text
            assert "look winter: 1 unique, 36 B base, 64 B with mipmaps" in text
            assert ("85.3 MiB with mipmaps" if side==4096 else "21.3 MiB with mipmaps") in text
            total = "100.0" if side==4096 else "36.0"
            assert f"{total} MiB with mipmaps, 1 unknown" in text
            print(side,len(before),"files unchanged",text)
            all_results[side]={"responses":result,"before":before,"after":after,"upstream":baseline,"file_sizes":{p:(game/p).stat().st_size for p in before}}
        (saved/"mcp-results.json").write_text(json.dumps(all_results,indent=2))
    print("Both projects passed over MCP stdio.", "Default and short match upstream." if len(sys.argv)>1 else "")
asyncio.run(run())
