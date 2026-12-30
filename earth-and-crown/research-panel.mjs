import inputs from './content/v7/production.json' with {type:'json'}

const cooperation = inputs.recipes.find(recipe => recipe.id === 'REC09')
const points = micro => (micro/1e6).toFixed(2).replace(/\.00$/, '')
const money = cents => (cents/100).toFixed(2)

export function researchPanel({body, label, send, render, locked}) {
  let slot = 0, selected, expanded = false, graphOpen = false

  function add(parent, tag, text, id) {
    const item = document.createElement(tag)
    parent.append(item)
    item.textContent = text
    if (id) item.id = id
    return item
  }

  return function show(view, treasury, national=false) {
    const {slots, pool, fee, switches, awards} = view
    const rows = national ? [...view.national,...view.rows] : [...view.rows,...view.national]
    const displayRows = national ? view.national : view.rows
    const byId = new Map(rows.map(row => [row.id, row]))
    const active = byId.get(slots[slot])
    const panel = add(body, 'section', '', 'research')
    const heading = add(panel, 'div', '', 'study-heading')
    add(heading, 'strong', '国家科研 · '+view.year+' 年')
    add(heading, 'span', slots.filter(Boolean).length+' / '+slots.length+' 槽在用')
    const button = (parent, id, text, onClick, disabled=false) => {
      const b = add(parent, 'button', text, id)
      b.type = 'button'
      b.disabled = disabled
      b.onclick = onClick
      return b
    }
    const list = add(panel, 'div', '', 'study-slots')
    slots.forEach((id, index) => {
      const topic = byId.get(id)
      const choose = button(list, 'slot-'+index, (index+1)+'　'+(topic?.name??'空闲'), () => {
        slot = index
        selected = undefined
        render()
      })
      choose.setAttribute('aria-pressed', String(index === slot))
      if (topic) {
        const status = topic.paused?'暂停':'研究中'
        add(choose, 'span', status+' '+topic.units+' / '+topic.turns)
      }
    })
    if (active) {
      const progress = add(panel, 'progress', '', 'study-progress')
      progress.setAttribute('aria-label', active.name+'进度')
      progress.max = active.turns
      progress.value = active.units
      const controls = add(panel, 'div', '', 'study-current')
      add(controls, 'span', active.id+' '+active.name+' · 基础还需 '+active.remaining+' 回合')
      const kind = active.paused?'ResumeResearch':'PauseResearch'
      button(controls, 'study-pause', active.paused?'恢复':'暂停', () =>
        send(kind,{slot,id:active.id}), locked())
      add(panel, 'small', '本月加速 '+active.extraUsed+' / 2 · 累计使用 '+active.spent+' 研究点')
    }

    const choices = add(panel, 'select', '', 'study-topic')
    choices.setAttribute('aria-label','查看课题与前置条件')
    const available = displayRows.filter(row => !row.reason)
    const group = (title, items) => {
      if (!items.length) return
      const group = document.createElement('optgroup')
      group.label = title
      for (const row of items) group.append(new Option(row.id+' '+row.name+' · '+row.branch, row.id))
      choices.append(group)
    }
    group('可立项', available)
    group('研究中及暂停', displayRows.filter(row => row.slot >= 0))
    group('条件未齐', displayRows.filter(row => row.reason && row.slot < 0 && !row.done))
    group('已掌握', displayRows.filter(row => row.done))
    if (!displayRows.some(t=>t.id===selected)) {
      selected = displayRows.find(t=>t.id===active?.id)?.id ?? available[0]?.id ?? displayRows[0].id
    }
    choices.value = selected
    choices.onchange = () => { selected=choices.value; render() }
    const topic = byId.get(selected)
    const detail = add(panel, 'div', '', 'study-detail')
    add(detail, 'strong', topic.name+' · '+(topic.reason || '可立项'))
    add(detail, 'p', topic.description)
    if (topic.done) {
      const event = awards.find(entry => entry.id === topic.id)
      add(detail,'small',event?'第 '+event.turn+' 回合取得':'开局已掌握 · 按剧本基准计算')
    }
    const deps = topic.requires.map(id => byId.get(id).name+(byId.get(id).done?' ✓':'')).join('、')
    add(detail, 'small', topic.minYear+' 年起 · 前置 '+(deps || '无'))
    if (topic.unlocks.length) add(detail, 'small', '设施前置 · '+topic.unlocks.join('、'))
    if (topic.pendingEffect) add(detail, 'small', '已预留效果，待对应系统接入。')
    if (!topic.done && topic.slot < 0) {
      add(detail, 'small', '保留进度 '+topic.units+' / '+topic.turns+' · 按基础速度还需 '+topic.remaining+' 回合')
    }
    if (national) add(detail,'small','仅适用本国专属部队')
    if (topic.slot !== slot) {
      if (active) {
        add(detail, 'p', '换题后「'+active.name+'」保留 '+active.kept+' / '+active.turns+
          (fee?' · 费用 '+money(fee)+(fee>treasury?'，国库不足':''):' · 本月首次免费'))
      }
      button(detail, 'study-start', active?'确认换题':'在第 '+(slot+1)+' 槽立项', () => {
        if (active) send('SwitchResearch',{slot,id:selected,previous:active.id,fee})
        else send('StartResearch',{slot,id:selected})
      }, locked() || !!topic.reason || !!active && fee>treasury)
    }

    const status = pool.reason || (pool.available < 6e6 ? '研究点不足 6' : '按槽号自动分配')
    add(panel, 'p', '可用研究点 '+points(pool.available)+' / 结余 '+points(pool.total)+' · '+status, 'study-points')
    const graph = add(panel, 'details','', 'study-graph')
    graph.open = graphOpen
    add(graph,'summary','科技依赖图 · '+displayRows.filter(t=>t.done).length+' / '+displayRows.length+' 已掌握')
    function showGraph() {
      if (!graph.isConnected) return
      graphOpen = graph.open
      if (!graphOpen || graph.querySelector('button')) return
      for (const row of displayRows) {
        const status = row.done?'已掌握':row.paused?'已暂停':row.slot>=0?'研究中':row.reason?'待解锁':'可立项'
        const entry = button(graph, 'tech-'+row.id, row.id+' '+row.name+' · '+status, () => {
          selected = row.id
          if (row.slot >= 0) slot = row.slot
          graphOpen = false
          render()
          document.getElementById('study-topic').focus()
        })
        const required = row.requires.map(id=>id+' '+byId.get(id).name+(byId.get(id).done?' ✓':'')).join('、')
        add(entry, 'small', row.minYear+' 年 · '+(required?'需要 '+required:'起点'))
      }
    }
    graph.ontoggle = showGraph
    showGraph()
    const info = add(panel, 'details','')
    info.open = expanded
    info.ontoggle = () => { if (info.isConnected) expanded=info.open }
    add(info,'summary','实验室与科研记录')
    add(info,'p','每回合基础进度 +1，每 6 点再加 1。每项每月最多加 2，至少用时 60%。断电、失去实验室或违约时只推进基础进度。')
    add(info,'p','每月首次换题免费，之后每次 '+money(view.repeatFee)+' 资金。旧进度保留 90%，向下取整。')
    add(info,'p','在实验室所在城的工厂排产勾选「'+cooperation.name+'」。每批需要 '+cooperation.workers+
      ' 名工人、'+cooperation.input.energy+' 能源、'+cooperation.input.cash+' 资金。')
    for (const lab of pool.labs) {
      add(info,'small', label(lab.city)+' · '+lab.city+' · '+(lab.powered?'通电':'断电')+
        (lab.planned?' · 已排产':' · 未排产')+' · 剩余 '+points(lab.free)+' 点')
    }
    for (const event of awards.slice().reverse()) {
      add(info,'p','第 '+event.turn+' 回合完成「'+byId.get(event.id).name+'」 · '+event.slots+' 槽')
    }
    for (const event of switches.slice().reverse()) {
      add(info,'small','第 '+event.turn+' 回合 '+event.previous+' → '+event.id+' · '+event.before+
        ' 留 '+event.kept+' · 支付 '+money(event.fee))
    }
  }
}
