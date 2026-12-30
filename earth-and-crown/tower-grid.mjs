import data from './content/v7/towerLinks.json' with {type:'json'}

export function online(node, turn) {
  return node.power && node.tuned && !node.broken &&
    !(node.jammedUntil >= turn) && !(node.offUntil > turn)
}

export function components(nodes, turn, links = [], cut = null) {
  const pending = new Set(Object.keys(nodes).filter(id => online(nodes[id], turn)))
  const edges = data.links.filter(edge => !cut || !edge.every(id=>cut.includes(id)))
  for (const link of links) {
    if (link.until > turn && link.ends.every(id => nodes[id]?.owner === link.owner)) {
      edges.push(link.ends)
    }
  }
  const parts = []
  for (const root of pending) {
    const part = [root]
    pending.delete(root)
    for (const id of part) {
      for (const [a,b] of edges) {
        const other = id === a ? b : id === b ? a : null
        if (!pending.has(other)) continue
        if (nodes[other].owner !== nodes[root].owner || nodes[other].band !== nodes[root].band) continue
        part.push(other)
        pending.delete(other)
      }
    }
    parts.push(part.sort())
  }
  return parts.sort((a,b) => b.length - a.length)
}

export function winterCut(s) {
  const loss = s.civic.towers.winterLoss
  if (!loss || s.turn>=loss.end || !s.sky.winter || s.sky.temperature>=0) return null
  return loss.ends
}

export function networkParts(s) {
  const {nodes,links} = s.civic.towers
  return components(nodes, s.turn, links, winterCut(s))
}

export function relayActive(s, kind) {
  const net=s.civic?.towers
  const service=net?.service
  if (service?.kind!==kind) return false
  const station=net.nodes[service.station]
  return station?.owner===s.actors[0] && station.power &&
    !(station.offUntil>s.turn) && !(station.jammedUntil>=s.turn)
}

export function signalDelay(s) {
  if (s.actors[0]!=='LEI' || s.map!==1029 || s.turn<163) return 0
  const parts=networkParts(s)
  const lost=['T2','T4'].some(id=>!parts.some(p=>p.includes(id)&&p.length>1&&s.civic.towers.nodes[id].owner==='LEI'))
  return lost && !relayActive(s,'military') ? 1 : 0
}

export function damageTower(s, id, lock = 0) {
  const node = s.civic.towers.nodes[id]
  if (!node || node.broken) throw Error('塔址无效或已损坏')
  if (node.shield > 0) {
    node.shield--
    return '谐振器抵消一次塔损'
  }
  node.broken = true
  node.repairFrom = s.turn + lock
  node.warningOnly = false
  return lock ? '导管拆除，第 '+node.repairFrom+' 回合起可修复' : '塔体损坏'
}

export function changeOwner(s, id, owner) {
  const net = s.civic.towers
  const tower = net.nodes[id]
  if (!tower || tower.owner === owner) return
  if (owner === s.actors[0] && online(tower, s.turn) && !net.captured) {
    net.captured = {id, turn:s.turn, from:tower.owner}
  }
  if (net.service?.station===id) delete net.service
  if (net.winterLoss?.ends.includes(id)) delete net.winterLoss
  tower.owner = owner
  net.links = net.links.filter(link => !link.ends.includes(id))
}

export function occupyTower(s, g) {
  const id = g.at
  const t = s.civic.towers.nodes[id]
  if (!t || t.owner === g.actor || g.order?.stance !== 'attack') return
  changeOwner(s, id, g.actor)
  s.civic.foreign.control[id] = {legal:t.legal, admin:g.actor, occupier:g.actor, tax:t.legal}
  for (const u of g.units) if (u.hp) u.captureTurn = s.turn
}
