import {test} from 'node:test'
import assert from 'node:assert/strict'
import {classify,fromFile,hid,simulate} from '../apps/field/reader.js'

test('CSV, TXT, teclado e simulador passam pelo mesmo contrato',()=>{
 const batch=fromFile('epc;tid;rssi;read_at\nabcdef00;1122334455667788;-45;2026-01-01T00:00:00Z')
 assert.equal(batch[0].source,'IMPORT')
 assert.equal(batch[0].epc,hid(' abcdef00 ')[0].epc)
 assert.equal(fromFile('abcdef00\nabcdef01').length,2)
 assert.equal(simulate(batch,1).length,0)
 assert.equal(simulate(batch,0)[0].source,'SIMULATOR')
 assert.throws(()=>hid('Z'))
})

test('classificação offline, kit e deduplicação',()=>{
 const ref={vehicles:[],equipment:[{id:'a',vehicle:'v',category:'c'},{id:'b',vehicle:'v',category:'c'}],
 tags:[{epc:'ABCDEF00',equipment:'a',status:'ACTIVE'}],kits:[{category:'c',vehicle:'v',quantity:2}]}
 const result=classify(ref,{vehicle_id:'v',reads:fromFile('abcdef00\nABCDEF00\nABCDEF01')})
 assert.deepEqual(result.rows.map(x=>x.result_status),['OK','UNKNOWN_TAG','MISSING'])
 assert.equal(result.kit[0].found,1)
})
