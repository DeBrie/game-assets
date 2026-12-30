Game Assets #315    |    feat/315-texture-memory    |    4374118

Open report.html offline. The page uses recorded measurements. It does not require the MCP server to be running.
mcp-results.json holds both projects' full responses and SHA-256 file inventories before and after the audit.
metal.txt lists dimensions, mipmaps enabled, level count and allocated bytes for individual Metal textures.
suite.log records the offline test results.

To reproduce the comparisons, extract this folder and use the project's dev environment.
Run from the root of the local #315 worktree with a clean copy of upstream e5c12ce available for the baseline.

    uv run python /path/to/verify.py /path/to/upstream
    uv run pytest -q tests/test_texture_memory.py
    uv run pytest -n 6 -q -rs

The baseline path is optional. verify.py creates two disposable game projects, launches server.py through an MCP stdio client, checks the responses and writes mcp-results.json next to the script. Re-running replaces this raw output file. The report retains the original results.

To repeat the device check on a Mac with Metal, from this folder run

    swift check.swift

The synthetic fixtures use uncompressed RGBA8 as the audit's pixel format. Metal allocatedSize is the size of one resource on this device. It includes device overhead and is not a measurement of a running game's total resident memory. Each size was allocated separately. The GLB fixtures use generated grids and embedded PNG data. No external assets or downloads were used in these checks.
