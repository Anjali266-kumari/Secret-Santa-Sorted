import assert from 'node:assert/strict';
import {makeDraw,recoverDraw} from './draw.ts';
const ids=['a','b','c','d']; const restrictions:[string,string][]=[['a','b']];
for(let i=0;i<100;i++){const d=makeDraw(ids,restrictions); assert.ok(d); assert.equal(new Set(Object.values(d)).size,4); for(const [a,b] of Object.entries(d)){assert.notEqual(a,b);assert.ok(!restrictions.some(([x,y])=>x===a&&y===b||x===b&&y===a));}}
assert.equal(makeDraw(['a','b'],[['a','b']]),null); assert.equal(makeDraw(['a'],[]),null);
const old={a:'b',b:'c',c:'d',d:'a'}; const recovery=recoverDraw(ids,[],old,'d'); assert.ok(recovery); assert.equal(Object.keys(recovery.assignments).length,3); assert.equal(recoverDraw(['a','b'],[],{a:'b',b:'a'},'a'),null);
console.log('Draw and recovery checks passed.');
