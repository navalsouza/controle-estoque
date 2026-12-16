"""Generate deterministic PNG app icons with standard library only."""
import struct
import zlib
import sys
from pathlib import Path

def chunk(kind, data):
    return struct.pack(">I", len(data)) + kind + data + struct.pack(">I", zlib.crc32(kind + data) & 0xffffffff)

def icon(size):
    # Box symbol stays inside the maskable safe circle.
    def inside(x, y, points):
        return all((b[0]-a[0])*(y-a[1])-(b[1]-a[1])*(x-a[0]) >= 0
                   for a, b in zip(points, points[1:]+points[:1]))
    top=[(.50,.23),(.76,.37),(.50,.51),(.24,.37)]
    left=[(.24,.37),(.50,.51),(.50,.77),(.24,.63)]
    right=[(.50,.51),(.76,.37),(.76,.63),(.50,.77)]
    tape=[(.39,.29),(.48,.25),(.74,.39),(.65,.44)]
    data=bytearray()
    for j in range(size):
        data.append(0)
        for i in range(size):
            x,y=(i+.5)/size,(j+.5)/size
            c=(23,79,120)
            for poly,color in [(top,(245,196,124)),(left,(204,143,65)),(right,(172,105,38)),(tape,(255,232,181))]:
                if inside(x,y,poly): c=color
            data.extend(c)
    return b'\x89PNG\r\n\x1a\n'+chunk(b'IHDR',struct.pack('>IIBBBBB',size,size,8,2,0,0,0))+chunk(b'IDAT',zlib.compress(data,9))+chunk(b'IEND',b'')

out=Path(sys.argv[1])
out.mkdir(parents=True,exist_ok=True)
for size in (192,512):
    (out / f'icon-{size}.png').write_bytes(icon(size))
