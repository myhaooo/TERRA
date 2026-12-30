import {readFileSync as read,writeFileSync as write} from 'node:fs'
const html=read('dist/index.html','utf8')
const inline=html.replace(/<script [^>]*src="([^"]+)"[^>]*><\/script>/,(_,path)=>
  '<script type="module">'+read('dist'+path,'utf8').replaceAll('</script>', '<\\/script>')+'</script>')
  .replace(/<link rel="stylesheet" [^>]*href="([^"]+)"[^>]*>/,(_,path)=>'<style>'+read('dist'+path,'utf8')+'</style>')
if(inline.includes('/assets/')) throw Error('外部资源未内嵌')
write('dist/泰拉：帝国时代.html',inline)
// Historical automation and local bookmarks still use this path.
write('dist/大地与冠冕.html',inline)
