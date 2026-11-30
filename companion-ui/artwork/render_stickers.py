"""Prepare the generated transparent art for small reactions, chat stickers and the club rail."""
import hashlib
import json
import re
from pathlib import Path
from PIL import Image, ImageChops, ImageFilter

artwork = Path(__file__).resolve().parent
sprites = artwork / 'sprites'
ui = artwork.parent
site = ui.parent
pack = json.loads((site/'companion_stickers.json').read_text())


def cut_cells(path, side):
    original = Image.open(path).convert('RGBA')
    grid = 314
    alpha = original.getchannel('A')
    mask = alpha.resize((grid,grid)).point(lambda p: 255 if p > 120 else 0).filter(ImageFilter.MedianFilter(3))
    pixels = bytearray(mask.tobytes())
    groups = [bytearray(len(pixels)) for _ in range(side*side)]
    for start, value in enumerate(pixels):
        if not value:
            continue
        todo, component = [start], []
        pixels[start] = 0
        while todo:
            point = todo.pop()
            component.append(point)
            for n in (point-grid, point+grid, point-1, point+1):
                if 0 <= n < len(pixels) and abs(n%grid - point%grid) <= 1 and pixels[n]:
                    pixels[n] = 0
                    todo.append(n)
        if len(component) < (100 if side==1 else 4):
            continue
        col = sum(p%grid for p in component)*side//(grid*len(component))
        row = sum(p//grid for p in component)*side//(grid*len(component))
        for p in component:
            groups[row*side+col][p] = 255
    for group in groups:
        mask = Image.frombytes('L',(grid,grid),bytes(group)).filter(ImageFilter.MaxFilter(3))
        mask = mask.resize(original.size,Image.Resampling.BILINEAR)
        masked = original.copy()
        masked.putalpha(ImageChops.multiply(alpha,mask))
        yield masked.crop(masked.getbbox())


def tile(image, size):
    canvas = Image.new('RGBA',(size,size))
    image.thumbnail((size-4,size-4),Image.Resampling.LANCZOS)
    canvas.alpha_composite(image,((size-image.width)//2,(size-image.height)//2))
    return canvas


def atlas(group, images, size):
    canvas = Image.new('RGBA',(size*4,size*4))
    for i,im in enumerate(images):
        canvas.alpha_composite(tile(im,size),(i%4*size,i//4*size))
    if group=='terrace':
        canvas.save(sprites/'岭足车友会-足球梗贴纸.png',optimize=True)
    digest = hashlib.sha256(canvas.tobytes()).hexdigest()[:12]
    name = 'stickers-'+group+'-'+digest+'.webp'
    canvas.save(ui/'pet-assets'/name,'WEBP',quality=88,method=6,alpha_quality=92)
    return 'pet-assets/'+name


car, = cut_cells(sprites/'room-car-original.png',1)
tile(car.copy(),384).save(sprites/'岭足车友会-群图标.png',optimize=True)
tile(car.copy(),96).save(site/'static/brand/car-club.png',optimize=True)
actions = {k:(sheet,int(row),int(col)) for k,sheet,row,col in re.findall(
    r"^  (\w+):\['(\w+)',(\d),(\d),", (ui/'src/aling-motion.js').read_text(), re.M)}
sheet_names = {'expression':'神态动作','assistant':'助手动作','pitch':'球场梗动作','touchline':'场边梗动作'}
versions = {key: hashlib.sha256((sprites/f'禁区影帝-{name}.png').read_bytes()).hexdigest()[:16]
            for key,name in sheet_names.items()}
def actor_cells():
    for key,*_ in pack['actor']:
        sheet,row,col = actions[key]
        strip = ui/'pet-assets'/f'{sheet}-{row}.{versions[sheet]}.webp'
        with Image.open(strip) as im:
            width = im.height
            cell = im.crop((col*width,0,(col+1)*width,width))
            yield cell.crop(cell.getchannel('A').point(lambda x: 255 if x>100 else 0).getbbox())

assets = {'actor':atlas('actor',actor_cells(),96),
          'terrace':atlas('terrace',cut_cells(sprites/'terrace-sticker-original.png',4),224)}
(ui/'src/sticker-atlases.json').write_text(json.dumps(assets))
print(assets)
