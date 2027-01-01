import test from 'node:test'
import assert from 'node:assert/strict'
import atlas from './atlas.json' with {type:'json'}
import {createPlaceIndex} from './vendor/dot/map.mjs'
import {displayName,displayText,searchPlaces} from './place-names.mjs'

for (const [map,id,placeId,old,label] of [
  [1029,'B3','A_B3','凡尔登','瓦莱讷大桥'],
  [1029,'L56','LEI64','科隆','克兰维茨'],
  [1096,'LEI64','LEI64','科隆','克兰维茨']
]) test('UI name and old search aliases '+map+'/'+id,()=>{
  const index=createPlaceIndex(atlas[map].cities,map)
  const town=index.get(id)
  assert.equal(town.placeId,placeId)
  assert.equal(town.name,old)
  assert.equal(displayName(town),label)
  assert.equal(displayName(town,old),label)
  assert.equal(displayName(town,'战役改名'),'战役改名')
  for(const q of [old,label,label.slice(-2),id,placeId,...town.otherNames]){
    assert.equal(searchPlaces(index,q).filter(t=>t.id===id).length,1,q)
  }
  assert.deepEqual(index.get(id),town)
  assert.equal(displayText('路线到'+old+'。'),'路线到'+label+'。')
})

test('UI alias cannot introduce a cross-era place or shadow an existing name',()=>{
  const index=createPlaceIndex(atlas[1096].cities,1096)
  assert.deepEqual(searchPlaces(index,'瓦莱讷大桥'),[])
  assert.deepEqual(searchPlaces(index,' '),[])
  assert.equal(displayName({placeId:'unrelated',name:'科隆'}),'科隆')
  for(const era of Object.values(atlas)){
    for(const name of ['瓦莱讷大桥','克兰维茨']){
      assert.equal(era.cities.some(t=>[t.name,t.placeId,t.id,...t.historical,...t.otherNames].includes(name)),false)
    }
  }
})
