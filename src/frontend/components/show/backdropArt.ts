// Draw the same composition at thumbnail and full slide resolutions.
const palettes = [
    ["Evergreen", "#081e1c", "#235546", "#eac882"],
    ["Midnight", "#09172e", "#284673", "#b7deff"],
    ["Plum", "#1a112b", "#62324f", "#ffbb98"],
    ["Harvest", "#281915", "#83432c", "#ffda92"],
    ["Indigo", "#151739", "#483c80", "#f2c3f6"],
    ["Slate", "#0c1622", "#374857", "#c4e0de"]
]
const motifs = ["Advent", "Calvary", "Foothills", "First light", "Candlelight", "Waves", "Cathedral", "Linen"]
export const designs = motifs.flatMap((motif, m) => palettes.map(([name, dark, mid, gold], p) =>
    ({ name: motif + " · " + name, motif, m, dark, mid, gold, seed: 1 + m * 47 + p * 173 })))

export function paint(canvas: HTMLCanvasElement, art: typeof designs[number], width: number) {
    canvas.width = width
    canvas.height = width * 9 / 16
    const c = canvas.getContext("2d")!
    c.scale(width/1920, width/1920)
    const { dark, mid, gold, m } = art
    let seed = art.seed
    const rand = () => (seed = seed * 16807 % 2147483647) / 2147483647
    const base = c.createLinearGradient(0,0,1920,1080)
    base.addColorStop(0,mid)
    base.addColorStop(.52,dark)
    base.addColorStop(1,mid)
    c.fillStyle = base
    c.fillRect(0,0,1920,1080)
    function glow(x:number,y:number,r:number,color:string) {
        const g = c.createRadialGradient(x,y,0,x,y,r)
        g.addColorStop(0,color)
        g.addColorStop(1,color.slice(0,7)+"00")
        c.fillStyle=g
        c.fillRect(x-r,y-r,r*2,r*2)
    }
    function line(points:number[], weight=3, color=gold) {
        c.beginPath()
        c.moveTo(points[0],points[1])
        for(let i=2;i<points.length;i+=2)c.lineTo(points[i],points[i+1])
        c.lineWidth=weight
        c.strokeStyle=color
        c.stroke()
    }
    function star(x:number,y:number,r:number) {
        c.beginPath()
        for(let i=0;i<16;i++) {
            const a=i*Math.PI/8, radius=i%2?r*.105:i%4?r*.47:r
            c.lineTo(x+Math.cos(a)*radius,y+Math.sin(a)*radius*1.32)
        }
        c.closePath()
        c.fillStyle=gold
        c.fill()
    }
    if(m===0 || m===1) {
        c.strokeStyle=gold+"bb"
        c.lineWidth=3
        c.strokeRect(34,34,1852,1012)
        if(m===0) {
            glow(1750,153,210,gold+"35")
            star(1750,153,72)
            line([896,917,1024,917,1006,952,914,952,896,917],5)
            line([913,979,946,952,974,952,1007,979],6)
            for(let i=0;i<4;i++)line([900+i*6,907-i*8,1020-i*6,907-i*8],3)
        } else {
            for(const x of [90,1830]) line([x,94,x,984],1,gold+"88")
            glow(960,142,190,gold+"30")
            line([960,78,960,215],7)
            line([916,122,1004,122],7)
            line([796,968,1124,968],2)
        }
    } else if(m===2 || m===3) {
        const x=m===2?1460:430
        glow(x,800,950,gold+"99")
        c.fillStyle=gold+"d0"
        c.beginPath();c.arc(x,818,106,0,Math.PI*2);c.fill()
        for(let j=0;j<5;j++) {
            c.beginPath();c.moveTo(0,1080)
            const phase=rand()*7
            let noise=0
            for(let i=0;i<=1920;i+=4) {
                noise=noise*.97+(rand()-.5)*8
                c.lineTo(i,790+65*j+60*Math.sin(phase+i/235)+27*Math.sin(i/85+j*3)+(m===2?noise:0))
            }
            c.lineTo(1920,1080);c.fillStyle=j<2?mid+"b0":dark+(j===2?"77":j===3?"aa":"ff");c.fill()
        }
    } else if(m===4) {
        for(let i=0;i<125;i++) {
            const x=rand()*1920,y=rand()*1080
            if(x>300&&x<1620&&y>200&&y<880)continue
            const r=8+rand()**3*105
            glow(x,y,r*2,gold+"26")
            c.beginPath();c.arc(x,y,r,0,Math.PI*2)
            c.fillStyle=gold+"26";c.fill()
        }
    } else if(m===5) {
        for(let i=0;i<65;i++) {
            c.beginPath();c.moveTo(-30,675+8*i)
            c.bezierCurveTo(550,1330-6*i,1390,450+15*i,1960,840+i*5)
            c.strokeStyle=gold+(i%10?"33":"88");c.lineWidth=2;c.stroke()
        }
        glow(1900,50,650,gold+"40")
    } else if(m===6) {
        for(let i=0;i<11;i++) {
            const inset=24*i
            for(const side of [1,-1]) {
                c.save();c.translate(960,0);c.scale(side,1)
                c.beginPath();c.moveTo(930-inset,1080);c.lineTo(930-inset,450)
                c.quadraticCurveTo(930-inset,120,0,-230+inset)
                c.strokeStyle=gold+(i%5?"44":"bb");c.lineWidth=i%5?2:4;c.stroke();c.restore()
            }
        }
    } else {
        for(let i=0;i<4500;i++) {
            const y=rand()*1080,x=rand()*1920
            line([0,y,1920,y+rand()*4],rand()*2,gold+"06")
            line([x,0,x+rand()*4,1080],rand()*2,dark+"0c")
        }
        line([100,110,410,110],4);line([1510,970,1820,970],4)
    }
    for(let i=0;i<12000;i++){
        c.fillStyle=i%2?"#ffffff0a":"#00000015"
        c.fillRect(rand()*1920,rand()*1080,2,2)
    }
    return canvas
}
