import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {calendarAt, resolveEmptyTurn, sample, startClock} from './turns.ts'

const rules=JSON.parse(readFileSync('../大地与冠冕_开发预备包/09_技术设计与接口规范/constants.json','utf8'))
const war=Object.freeze({map:1029,epoch:Object.freeze(rules.warEpoch),actor:'GAU',seed:42})

test('six segments, month lengths, years and checkpoints',()=>{
  assert.throws(()=>calendarAt(war.epoch,0),RangeError)
  assert.deepEqual(rules.days.map((_,i)=>calendarAt(war.epoch,i+1).date[2]),rules.days)
  for(const [turn,y,m,d,days] of [
    [1,1029,8,1,5],[12,1029,9,26,5],[25,1029,12,1,5],[30,1029,12,26,6],[31,1030,1,1,5],
    [42,1030,2,26,3],[43,1030,3,1,5],[162,1031,10,26,6],[163,1031,11,1,5],
    [186,1032,2,26,4],[187,1032,3,1,5]
  ])assert.deepEqual(calendarAt(war.epoch,turn),{turn,date:[y,m,d],days})
  assert.deepEqual(calendarAt(rules.worldEpoch,13).date,[1097,1,1])
})

test('empty turns retain the old clock and only signal each boundary once',()=>{
  const first=startClock(war)
  let clock=first
  const months=[],seasons=[]
  for(let i=1;i<=36;i++){
    const phases=[]
    clock=resolveEmptyTurn(clock,step=>{
      phases.push(step.phase)
      if(step.settleMonth)months.push([i,step.phase])
      if(step.reviewSeason)seasons.push([i,step.phase])
    })
    assert.deepEqual(phases,['opening','orders','movement','combatAndDelivery','development','reports'])
  }
  assert.deepEqual(months,[6,12,18,24,30,36].map(n=>[n,'development']))
  assert.deepEqual(seasons,[[18,'development'],[36,'development']])
  assert.equal(first.turn,1)
  assert.deepEqual(clock.date,[1030,2,1])
})

test('replay is independent of date queries and other streams',()=>{
  function replay(query){
    let clock=startClock(war)
    const samples=[]
    for(let i=0;i<163;i++){
      const {turn,scenario:{seed,epoch}}=clock
      samples.push(sample(seed,turn,'weather','G1',0))
      if(query){
        calendarAt(epoch,turn).date.join('/')
        sample(seed,turn,'ui','G1',0)
        sample(seed,turn,'weather','G2',1)
      }
      samples.push(sample(seed,turn,'weather','G1',1))
      clock=resolveEmptyTurn(clock)
    }
    return samples
  }
  assert.deepEqual(replay(true),replay(false))
  const draws=[[42,1,'weather','G1',0],[43,1,'weather','G1',0],[42,2,'weather','G1',0],
    [42,1,'combat','G1',0],[42,1,'weather','G2',0],[42,1,'weather','G1',1]].map(args=>sample(...args))
  assert.equal(new Set(draws).size,draws.length)
  assert.ok(draws.every(x=>x>=0&&x<1))
})
