from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen

NAVY="#0D2147"
SYMBOL='<path d="M64 40H192A16 16 0 0 1 208 56V80A16 16 0 0 1 192 96H104V200A16 16 0 0 1 88 216H64A16 16 0 0 1 48 200V56A16 16 0 0 1 64 40Z"/><rect x="128" y="120" width="64" height="48" rx="14"/>'
SMALL='<path d="M54 32H202A14 14 0 0 1 216 46V82A14 14 0 0 1 202 96H104V210A14 14 0 0 1 90 224H54A14 14 0 0 1 40 210V46A14 14 0 0 1 54 32Z"/><rect x="136" y="128" width="72" height="56" rx="12"/>'

f=TTFont('manrope.woff2')
f=instantiateVariableFont(f,{"wght":700})
gs=f.getGlyphSet(); cmap=f.getBestCmap(); upm=f['head'].unitsPerEm
cap=f['OS/2'].sCapHeight

def wordmark(text, cap_px, x0, baseline, tracking_em=-0.02):
    s=cap_px/cap; x=0.0; parts=[]
    for ch in text:
        g=cmap[ord(ch)]
        pen=SVGPathPen(gs)
        tp=TransformPen(pen,(s,0,0,-s,x0+x*s,baseline))
        gs[g].draw(tp); parts.append(pen.getCommands())
        x+=gs[g].width + tracking_em*upm
    width=(x - tracking_em*upm)*s
    return ' '.join(parts), width

def svg(vb, body, title, fill=NAVY, bg=None):
    rect=f'<rect width="100%" height="100%" fill="{bg}"/>' if bg else ''
    return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{vb}" role="img" aria-label="{title}"><title>{title}</title>{rect}<g fill="{fill}">{body}</g></svg>\n'

# symbol files
open('fleetos-symbol.svg','w').write(svg("0 0 256 256",SYMBOL,"FleetOS"))
open('fleetos-symbol-small.svg','w').write(svg("0 0 256 256",SMALL,"FleetOS"))
# horizontal lockup: F stands 40..216; wordmark cap height 104, caps centred on 128
capH=104; base=128+capH/2
wm,w=wordmark("FleetOS",capH,300,base)
H_W=int(300+w+24)
body_h=SYMBOL+f'<path d="{wm}"/>'
open('fleetos-horizontal.svg','w').write(svg(f"0 0 {H_W} 256",body_h,"FleetOS"))
open('fleetos-horizontal-reversed.svg','w').write(svg(f"-64 -24 {H_W+128} 304",body_h,"FleetOS",fill="#FFFFFF",bg=NAVY).replace('<rect width="100%" height="100%"',f'<rect x="-64" y="-24" width="{H_W+128}" height="304"'))
# stacked: symbol centred above wordmark
capS=64; wm2,w2=wordmark("FleetOS",capS,0,0)
W=int(max(256,w2)+32); sx=(W-256)/2; wx=(W-w2)/2
wm2,_=wordmark("FleetOS",capS,wx,256+28+capS)
body_s=f'<g transform="translate({sx:.1f},0)">{SYMBOL}</g><path d="{wm2}"/>'
open('fleetos-stacked.svg','w').write(svg(f"0 0 {W} {256+28+capS+24}",body_s,"FleetOS"))
# wordmark only
wm3,w3=wordmark("FleetOS",capH,0,capH+8)
open('fleetos-wordmark.svg','w').write(svg(f"0 0 {int(w3)+4} {capH+40}",f'<path d="{wm3}"/>',"FleetOS"))
print("ok", H_W, W)
