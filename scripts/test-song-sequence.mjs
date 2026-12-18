import assert from "node:assert/strict"
import { jumpTargets, moveSection } from "../src/frontend/components/show/songSequence.ts"

const verse={id:"verse",children:{second:{background:"sky"}}}
const chorus={id:"chorus",transition:{duration:1}}
const reprise={id:"chorus",background:"night"}
const sequence=[verse,chorus,{id:"bridge"},reprise]
const reordered=moveSection(sequence,3,1)
assert.deepEqual(reordered,[verse,reprise,chorus,{id:"bridge"}])
assert.deepEqual(moveSection(reordered,1,3),sequence)
assert.equal(moveSection(sequence,-1,1),sequence)
assert.equal(moveSection(sequence,0,4),sequence)
assert.equal(moveSection(sequence,0,2)[2].children.second.background,"sky")
const flat=[verse,{id:"second",parent:"verse"},chorus,
    {id:"bridge",disabled:true},{id:"end",parent:"bridge"},reprise,{id:"skip",disabled:true}]
assert.deepEqual(jumpTargets(flat).map(s=>[s.first,s.last,s.target]),[[0,1,0],[2,2,2],[3,4,4],[5,5,5],[6,6,-1]])
assert.deepEqual(jumpTargets([]),[])
console.log("Section movement, repeats, backgrounds, jump positions and disabled pages passed")
