import {stripTypeScriptTypes} from "node:module"
import {readFileSync} from "node:fs"
import assert from "node:assert/strict"

const source=readFileSync(new URL("../src/electron/output/helpers/OutputVisibility.ts",import.meta.url),"utf8")
const area={x:0,y:30,width:1440,height:820}
const bounds={x:0,y:0,width:1920,height:1080}
const screens=[{id:1,workArea:area,bounds:{...area,y:0,height:900}}]
let visible=false,rect
const window={setBounds:b=>rect=b,showInactive(){visible=true},moveTop(){},isDestroyed:()=>false,isAlwaysOnTop:()=>true,setKiosk(){},hide(){visible=false}}
const runtime={window}
let movable,resizable,pinned,parent,toolbar
Object.assign(window,{
    setParentWindow:w=>parent=w,setMovable:v=>movable=v,setResizable:v=>resizable=v,
    setMinimumSize(){},setMaximumSize(){},
    webContents:{send(_,msg){assert.equal(msg.channel,"REHEARSAL");toolbar=msg.data}}
})
const helper={getOutput:()=>runtime,Bounds:{moveEnabled:false,updateBounds:data=>rect=data.bounds,disableWindowMoveListener(){}}}
const mocks={OutputHelper:helper,OutputBounds:helper.Bounds,screen:{getAllDisplays:()=>screens},mainWindow:{isDestroyed:()=>false,getBounds:()=>area},isMac:true,setOutputAlwaysOnTop(w,v){pinned=v},toApp(){},MAIN:1,OUTPUT:2}
const lifecycle=readFileSync(new URL("../src/electron/output/helpers/OutputLifecycle.ts",import.meta.url),"utf8")
const constraints=lifecycle.slice(lifecycle.indexOf("    static updateWindowConstraints("),lifecycle.indexOf("    private static closingAllOutputs"))
helper.Lifecycle=new Function("OutputHelper",stripTypeScriptTypes("class Lifecycle {"+constraints+"}")+";return Lifecycle")(helper)
const visibility=new Function(...Object.keys(mocks),stripTypeScriptTypes(source.replace(/^import .*$/gm,"").replace("export class","class"))+";return OutputVisibility")(...Object.values(mocks))
const primary={id:"default",enabled:true,screen:null,bounds}
assert.equal(visibility.toggleOutput(primary,true,true,true),false)
assert.equal(visible,false)
assert.equal(visibility.toggleOutput(primary,true,false,true),true)
assert.ok(visible && rect.width<area.width/2 && rect.y>=area.y && rect.x+rect.width<=area.width && rect.y+rect.height<=area.y+area.height)
assert.ok(Math.abs(rect.height-rect.width*9/16)<=1)
assert.equal(primary.bounds.width,1920)
assert.equal(visibility.toggleOutput(primary,false,false,true),false)
assert.equal(visible,false)
assert.deepEqual(rect,bounds)
// Selecting the built-in Mac screen previously bypassed rehearsal mode.
const laptop={...primary,screen:"1",bounds:{x:0,y:0,width:1728,height:1117}}
screens[0].bounds={...laptop.bounds}
screens[0].workArea={x:0,y:32,width:1728,height:1040}
assert.equal(visibility.toggleOutput(laptop,true,false,true),true)
assert.deepEqual([movable,resizable,pinned,toolbar],[true,true,false,true])
assert.equal(parent,mocks.mainWindow)
assert.ok(visible && rect.width<864 && rect.height<520 && rect.y>=32)
assert.equal(laptop.bounds.width,1728)
assert.equal(visibility.toggleOutput(laptop,false,false,true),false)
assert.equal(visible,false)
screens.push({id:2,bounds:{...bounds,x:1440}})
assert.equal(visibility.toggleOutput({...primary,screen:"2",bounds:screens[1].bounds},true,false,true),true)
assert.deepEqual(rect,screens[1].bounds)
assert.deepEqual([movable,resizable,pinned,toolbar,parent],[false,false,true,false,null])
console.log("Single-display rehearsal, stop, startup guard and projector routing passed")

// Exercise the actual picker callback. It should only request a window, never
// send a second full-screen resize or rewrite the saved output.
const picker=readFileSync(new URL("../src/frontend/components/settings/Screens.svelte",import.meta.url),"utf8")
const callback=picker.slice(picker.indexOf("function changeOutputScreen("),picker.indexOf("function lockScreen("))
const calls=[]
const context={currentScreen:laptop,screenId:laptop.id,screens:[screens[0]],activePopup:{set(){}},alertMessage:{set(){}},toggleOutputs:(ids,options)=>calls.push({ids,options})}
const select=new Function(...Object.keys(context),stripTypeScriptTypes(callback)+";return changeOutputScreen")(...Object.values(context))
select({detail:screens[0]})
assert.deepEqual(calls,[{ids:["default"],options:{state:true}}])
console.log("Single-display picker passed")
