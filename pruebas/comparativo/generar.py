# Set FIJO de 12 cartas para comparar pre-gradeadores (la misma foto va a todas las apps).
# Cada carta = imagen oficial (TCGdex) sin su borde, puesta dentro de un borde amarillo de ancho CONOCIDO
# (centrado exacto) + desgaste y superficie pintados a mano (verdad conocida) → "foto" sobre paño oscuro.
# Uso: python pruebas/comparativo/generar.py   → .local_test/comparativo/A.jpg … L.jpg + verdad.json
import io, json, math, os, random, urllib.request
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

RAIZ = os.path.join(os.path.dirname(__file__), '..', '..')
OUT = os.path.join(RAIZ, '.local_test', 'comparativo')
os.makedirs(OUT, exist_ok=True)
CW, CH, RC, S = 630, 880, 30, 56          # carta a 0,1 mm/px; radio 3 mm; borde total por eje 5,6 mm
BC = (255, 227, 95)

def oficial(path):
    cache = os.path.join(OUT, path.replace('/', '_') + '.png')
    if not os.path.exists(cache):
        urllib.request.urlretrieve(f'https://assets.tcgdex.net/en/{path}/high.png', cache)
    return Image.open(cache).convert('RGBA')

# La carta ES la imagen oficial (mismo dibujo, misma escala, como una carta real), con el cuadro interior
# corrido dentro del borde amarillo para darle el centrado pedido. Borde impreso de estas cartas: 24 px.
B0 = 24
def carta(path, lr, tb):
    of = oficial(path)
    w, h = of.size
    rnd = np.random.default_rng(1)
    fondo = (np.zeros((h, w, 3), np.float32) + BC + rnd.normal(0, 2.0, (h, w, 3))).clip(0, 255).astype(np.uint8)
    im = Image.fromarray(fondo)
    cara = of.convert('RGB').crop((B0, B0, w - B0, h - B0))
    Sx, Sy = 2 * B0, 2 * B0
    L, T = round(Sx * lr / 100), round(Sy * tb / 100)
    im.paste(cara, (L, T))
    im = im.resize((CW, CH), Image.LANCZOS)        # 600×825 → 63×88 mm (lo mismo que hace la app con la oficial)
    return im, {'lr': L / Sx * 100, 'tb': T / Sy * 100}

def mascara():
    m = Image.new('L', (CW, CH), 0); ImageDraw.Draw(m).rounded_rectangle((0, 0, CW - 1, CH - 1), RC, fill=255); return m

def blanco(r):
    return (int(236 + r.random() * 16), int(234 + r.random() * 16), int(226 + r.random() * 18))

def desgaste(im, defs, seed):
    r = random.Random(seed); g = ImageDraw.Draw(im)
    for d in defs:
        if d['tipo'] in ('punto', 'tramo'):
            horiz = d['lado'] in ('top', 'bottom'); Lg = CW if horiz else CH
            half = d['r'] if d['tipo'] == 'punto' else d['len'] / 2
            for u in range(int(d['pos'] * Lg - half), int(d['pos'] * Lg + half) + 1):
                prof = math.sqrt(max(0, d['r'] ** 2 - (u - d['pos'] * Lg) ** 2)) if d['tipo'] == 'punto' else d['prof'] * (0.5 + r.random())
                if prof <= 0.3: continue
                p = int(round(prof)); c = blanco(r)
                if d['lado'] == 'top': g.rectangle((u, 0, u, p), fill=c)
                elif d['lado'] == 'bottom': g.rectangle((u, CH - 1 - p, u, CH - 1), fill=c)
                elif d['lado'] == 'left': g.rectangle((0, u, p, u), fill=c)
                else: g.rectangle((CW - 1 - p, u, CW - 1, u), fill=c)
        elif d['tipo'] == 'esquina':
            cx = RC if d['esq'][1] == 'L' else CW - RC; cy = RC if d['esq'][0] == 'T' else CH - RC
            a0 = {'TL': 180, 'TR': 270, 'BR': 0, 'BL': 90}[d['esq']]
            for k in range(61):
                t = a0 + 90 * (0.5 + (k / 60 - 0.5) * d['arco']); pr = d['prof'] * (0.6 + r.random() * 0.8)
                for s in np.arange(0, pr, 0.5):
                    rr = RC - s; x = cx + rr * math.cos(math.radians(t)); y = cy + rr * math.sin(math.radians(t))
                    g.rectangle((x - 1, y - 1, x + 1, y + 1), fill=blanco(r))

def superficie(im, defs):
    capa = Image.new('RGBA', im.size, (0, 0, 0, 0)); g = ImageDraw.Draw(capa)
    for d in defs:
        if d['tipo'] == 'rayon':
            g.line((d['x0'], d['y0'], d['x1'], d['y1']), fill=(255, 255, 255, int(255 * d.get('a', 0.55))), width=d.get('w', 2))
        elif d['tipo'] == 'mancha':
            for rad in range(int(d['r']), 0, -1):
                a = int(140 * (1 - rad / d['r']))
                g.ellipse((d['x'] - rad, d['y'] - rad, d['x'] + rad, d['y'] + rad), fill=(90, 60, 30, a))
    return Image.alpha_composite(im.convert('RGBA'), capa).convert('RGB')

def foto(im, seed, deg=2.0):
    rnd = np.random.default_rng(seed)
    W, H = 1500, 2000
    fondo = np.zeros((H, W, 3), np.float32) + (38, 38, 42)
    yy = np.linspace(0, 1, H)[:, None, None]; fondo += yy * 10 + rnd.normal(0, 3, fondo.shape)
    k = 0.72 * H / CH
    c = im.resize((int(CW * k), int(CH * k)), Image.LANCZOS)
    m = mascara().resize(c.size, Image.LANCZOS)
    rgba = c.convert('RGBA'); rgba.putalpha(m)
    rgba = rgba.rotate(deg, resample=Image.BICUBIC, expand=True)
    f = Image.fromarray(fondo.clip(0, 255).astype(np.uint8))
    x, y = (W - rgba.width) // 2, (H - rgba.height) // 2
    f.paste(rgba, (x, y), rgba)
    # esquinas reales de la carta en la foto
    cx, cy = W / 2, H / 2; a = math.radians(-deg)
    pts = [[(-c.width / 2) * s1, (-c.height / 2) * s2] for s1, s2 in ((1, 1), (-1, 1), (-1, -1), (1, -1))]
    real = [[cx + px * math.cos(a) - py * math.sin(a), cy + px * math.sin(a) + py * math.cos(a)] for px, py in pts]
    f = f.filter(ImageFilter.GaussianBlur(0.7))
    arr = np.asarray(f).astype(np.float32) + rnd.normal(0, 2.5, (H, W, 3))
    return Image.fromarray(arr.clip(0, 255).astype(np.uint8)), real

# PSA esperado (reglas públicas de PSA): centrado 55/45 → 10, 60/40 → 9, 65/35 → 8, 70/30 → 7, 75/25 → 6, 80/20 → 5,
# 85/15 → 4; blanqueado/rayones según su tamaño y cantidad.
SET = [
  ('A', 'xy/xy1/10', 50, 50, [], [], (10, 10), 'perfecta: centrada y limpia'),
  ('B', 'sm/sm12/10', 55, 50, [], [], (9, 10), 'centrado 55/45 (límite del 10), limpia'),
  ('C', 'xy/xy7/20', 63, 50, [], [], (8, 8), 'centrado 63/37, limpia'),
  ('D', 'swsh/swsh12.5/160', 50, 50, [{'tipo': 'esquina', 'esq': 'TR', 'arco': 0.6, 'prof': 2.5}], [], (8, 9), 'una esquina con blanqueado leve'),
  ('E', 'xy/xy1/10', 50, 50, [{'tipo': 'tramo', 'lado': 'left', 'pos': 0.35, 'len': 120, 'prof': 2.5}, {'tipo': 'tramo', 'lado': 'bottom', 'pos': 0.6, 'len': 90, 'prof': 2},
                              {'tipo': 'punto', 'lado': 'right', 'pos': 0.7, 'r': 5}, {'tipo': 'punto', 'lado': 'top', 'pos': 0.3, 'r': 4}], [], (6, 8), 'bordes con varios tramos blanqueados'),
  ('F', 'sm/sm12/10', 50, 50, [{'tipo': 'esquina', 'esq': e, 'arco': 0.9, 'prof': 4.5} for e in ('TL', 'TR', 'BR', 'BL')], [], (4, 6), 'las 4 esquinas peladas'),
  ('G', 'xy/xy7/20', 50, 50, [], [{'tipo': 'rayon', 'x0': 180, 'y0': 260, 'x1': 380, 'y1': 420}], (7, 8), 'rayón visible en el dibujo'),
  ('H', 'swsh/swsh12.5/160', 50, 50, [], [{'tipo': 'mancha', 'x': 330, 'y': 520, 'r': 22}], (5, 7), 'mancha en la superficie'),
  ('I', 'xy/xy1/10', 58, 46, [{'tipo': 'punto', 'lado': 'bottom', 'pos': 0.4, 'r': 4}], [{'tipo': 'rayon', 'x0': 200, 'y0': 600, 'x1': 300, 'y1': 650, 'a': 0.3, 'w': 1}], (7, 9), 'normal: 58/42, un puntito y un rayón fino'),
  ('J', 'sm/sm12/10', 50, 75, [], [], (6, 6), 'centrado arriba/abajo 75/25, limpia'),
  ('K', 'xy/xy7/20', 52, 50, [{'tipo': 'punto', 'lado': 'left', 'pos': 0.6, 'r': 3}, {'tipo': 'punto', 'lado': 'top', 'pos': 0.7, 'r': 3}], [], (8, 9), 'dos puntitos de blanqueado'),
  ('L', 'swsh/swsh12.5/160', 85, 50, [{'tipo': 'esquina', 'esq': e, 'arco': 0.7, 'prof': 3} for e in ('TL', 'BR')], [{'tipo': 'rayon', 'x0': 150, 'y0': 300, 'x1': 420, 'y1': 330}], (3, 4), 'mala: 85/15, esquinas y rayón'),
]

verdad = {}
for i, (id_, path, lr, tb, des, sup, psa, desc) in enumerate(SET):
    im, cen = carta(path, lr, tb)
    desgaste(im, des, 100 + i)
    im = superficie(im, sup)
    ph, real = foto(im, 7 + i, deg=2.0 if i % 2 == 0 else -1.5)
    ph.save(os.path.join(OUT, f'{id_}.jpg'), quality=92)
    verdad[id_] = {'path': path, 'centrado': cen, 'desgaste': des, 'superficie': sup, 'psa': psa, 'desc': desc, 'real': real}
json.dump(verdad, open(os.path.join(OUT, 'verdad.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
print('ok', len(verdad))

# dorso limpio, el MISMO para todas las cartas (centrado 52/50): solo para las apps que piden el dorso
def dorso():
    im = Image.new('RGB', (CW, CH), (10, 64, 116))
    src = Image.open(os.path.join(RAIZ, '.local_test', 'back.jpg')).convert('RGB').crop((33, 37, 626, 882))
    Sb, Stb = 63, 71
    L, T = round(Sb * 0.52), round(Stb * 0.50)
    im.paste(src.resize((CW - Sb, CH - Stb), Image.LANCZOS), (L, T))
    ph, real = foto(im, 99, deg=1.0)
    ph.save(os.path.join(OUT, 'dorso.jpg'), quality=92)
    return {'lr': L / Sb * 100, 'tb': T / Stb * 100}
verdad['dorso'] = dorso()
json.dump(verdad, open(os.path.join(OUT, 'verdad.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
print('dorso', verdad['dorso'])
