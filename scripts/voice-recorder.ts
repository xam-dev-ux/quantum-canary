// Records the human narration one subtitle at a time. Run: npm run voice -> http://localhost:8790
// Clips are saved to video/voice/<n>.webm (not committed).
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";

const src = readFileSync("scripts/record-demo.ts", "utf8");
const lines: string[] = [];
for (const call of src.matchAll(/await say\(([\s\S]*?)\);/g)) {
  for (const quoted of call[1]!.matchAll(/"((?:[^"\\]|\\.)*)"/g)) lines.push(quoted[1]!);
}
// Seconds available for each line in the trimmed video.
const T = [10.76, 17.96, 25.8, 33.76, 41.12, 47.04, 54.16, 60.04, 95.36, 103.44, 109.08, 116.28, 123.2, 128.84, 137.48, 144.76, 152.72, 160.36, 165.56, 172.88, 178.92, 186.16, 194.28, 206.44];
const slots = lines.map((_, i) => Math.min(T[i + 1]! - T[i]!, 12));

const PAGE = `<!doctype html><meta charset="utf-8"><title>Voice recorder</title><link rel="icon" href="data:,">
<style>body{font:20px/1.5 system-ui;max-width:800px;margin:40px auto;padding:0 20px;background:#0f1216;color:#e8ecf1}
#line{font-size:34px;min-height:150px}button{font:20px system-ui;padding:10px 18px;margin:0 8px 8px 0}.on{background:#f47272}</style>
<h2 id="n"></h2><div id="line"></div><p id="info"></p>
<button id="prev">Previous</button><button id="rec">Record (space)</button><button id="play">Listen</button><button id="next">Next</button>
<script>
const lines=${JSON.stringify(lines)}, slots=${JSON.stringify(slots)};
const $=(id)=>document.getElementById(id); let i=0, rec, started;
function show(msg){ $("n").textContent="Line "+(i+1)+" of "+lines.length; $("line").textContent=lines[i];
  $("info").textContent=msg||("You have "+slots[i].toFixed(1)+" seconds."); }
async function toggle(){
  if(rec){ rec.stop(); return; }
  const stream=await navigator.mediaDevices.getUserMedia({audio:{noiseSuppression:true,echoCancellation:true}});
  const chunks=[]; rec=new MediaRecorder(stream); rec.ondataavailable=(e)=>chunks.push(e.data);
  rec.onstop=async()=>{ stream.getTracks().forEach(t=>t.stop()); const took=(Date.now()-started)/1000; rec=null;
    $("rec").textContent="Record (space)"; $("rec").className="";
    await fetch("/clip/"+i,{method:"POST",body:new Blob(chunks)});
    show("Saved: "+took.toFixed(1)+"s of "+slots[i].toFixed(1)+"s"+(took>slots[i]?" - too long, record it again":"")); };
  started=Date.now(); rec.start(); $("rec").textContent="Stop (space)"; $("rec").className="on";
}
const go=(d)=>{ if(rec) return; i=Math.max(0,Math.min(lines.length-1,i+d)); show(); };
$("rec").onclick=toggle; $("prev").onclick=()=>go(-1); $("next").onclick=()=>go(1);
$("play").onclick=()=>new Audio("/clip/"+i+"?"+Date.now()).play().catch(()=>show("Nothing recorded yet."));
onkeydown=(e)=>{ if(e.code==="Space"){e.preventDefault();toggle();} if(e.code==="ArrowRight")go(1); if(e.code==="ArrowLeft")go(-1); };
show();
</script>`;

mkdirSync("video/voice", { recursive: true });
createServer((req, res) => {
  const clip = /^\/clip\/(\d{1,2})(\?.*)?$/.exec(req.url ?? "");
  if (clip && req.method === "POST") {
    const chunks: Buffer[] = [];
    req.on("data", (c: Buffer) => chunks.push(c));
    req.on("end", () => {
      writeFileSync(`video/voice/${clip[1]}.webm`, Buffer.concat(chunks));
      res.writeHead(204).end();
    });
  } else if (clip) {
    const file = `video/voice/${clip[1]}.webm`;
    if (!existsSync(file)) return void res.writeHead(404).end();
    res.writeHead(200, { "content-type": "audio/webm" }).end(readFileSync(file));
  } else {
    res.writeHead(200, { "content-type": "text/html; charset=utf-8" }).end(PAGE);
  }
}).listen(8790, "127.0.0.1", () => console.log(`${lines.length} lines -> http://localhost:8790  (Ctrl+C to stop)`));
