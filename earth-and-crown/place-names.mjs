// UI-only aliases. IDs and source records are immutable; campaign renames still take precedence.
// Original provisional localization, not official toponyms. See audit/ for collision and scope checks.
export const placeRenames = Object.freeze([
  Object.freeze({placeId:'A_B3', former:'凡尔登', label:'瓦莱讷大桥'}),
  Object.freeze({placeId:'LEI64', former:'科隆', label:'克兰维茨'})
])
const byPlace = new Map(placeRenames.map(rule=>[rule.placeId,rule]))

/** @param {{placeId:string, name:string}} town @param {string | undefined | null} [runtimeName] */
export function displayName(town,runtimeName) {
  const rule=byPlace.get(town.placeId)
  const name=runtimeName??town.name
  return rule && name===rule.former ? rule.label : name
}

/** For legacy sentences and routing prompts containing source labels. Never apply to IDs or save content. */
export function displayText(text) {
  let result=String(text).replaceAll('凡尔登大桥','瓦莱讷大桥')
  for(const {former,label} of placeRenames) result=result.replaceAll(former,label)
  return result
}

/** Preserve the engine's substring, place ID and alias lookup. New names also support partial input. */
export function searchPlaces(index,query) {
  const q=String(query).normalize('NFKC').trim().toLowerCase()
  if(!q)return []
  const matches=index.search(q)
  for(const rule of placeRenames){
    if(!rule.label.includes(q))continue
    const row=index.byPlaceId(rule.placeId)
    if(!row || row.name!==rule.former || matches.some(t=>t.id===row.id))continue
    if(rule.label===q)matches.unshift(row)
    else matches.push(row)
  }
  return matches
}
