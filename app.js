(() => {
  "use strict";
  const $ = (s, root=document) => root.querySelector(s);
  const $$ = (s, root=document) => [...root.querySelectorAll(s)];
  const PITCHES = ["F#","G","G#","A","A#","B","C","C#","D","D#","E","F"];
  const INSTRUMENTS = [
    ["harp","Harp","harp.png","harp.fsb",0],
    ["bass","Bass","bass.png","bassattack.fsb",-24],
    ["bass_drum","Bass Drum","bass_drum.png","bd.fsb",null],
    ["snare","Snare Drum","snare.png","snare.fsb",null],
    ["hi_hat","Hi-Hat","hi_hat.png","hat.fsb",null],
    ["bell","Bell","bell.png","bell.fsb",24],
    ["flute","Flute","flute.png","flute.fsb",12],
    ["chime","Chime","chime.png","icechime.fsb",24],
    ["guitar","Guitar","guitar.png","guitar.fsb",-12],
    ["xylophone","Xylophone","xylophone.png","xylobone.fsb",24],
    ["iron_xylophone","Iron Xylophone","iron_xylophone.png","iron_xylophone.fsb",0],
    ["cow_bell","Cow Bell","cow_bell.png","cow_bell.fsb",12],
    ["didgeridoo","Didgeridoo","didgeridoo.png","didgeridoo.fsb",-24],
    ["bit","Bit","bit.png","bit.fsb",0],
    ["banjo","Banjo","banjo.png","banjo.fsb",0],
    ["pling","Pling","pling.png","pling.fsb",0],
    ["trumpet","Trumpet","trumpet.png","trumpet.fsb",0],
    ["exposed_trumpet","Exposed Trumpet","exposed_trumpet.png","trumpet_exposed.fsb",0],
    ["weathered_trumpet","Weathered Trumpet","weathered_trumpet.png","trumpet_weathered.fsb",0],
    ["oxidized_trumpet","Oxidized Trumpet","oxidized_trumpet.png","trumpet_oxidized.fsb",0]
  ];
  const WINDOW_STEPS=128,WINDOW_SHIFT=64;
  const LOCAL_PROJECT_KEY="instrumentalcraft.local-project.v1";
  const state = { bpm:89, steps:32, windowStart:0, operationBusy:false, operationTimer:0, saveTimer:0, tracks:[], activeTab:"notes", selectedPalette:null, selection:new Set(), pointerDrag:null, suppressClickUntil:0, playing:false, elapsed:0, lastFrame:0,
    audio:null, fsbModule:null, decoded:new Map(), loading:new Map(), decoderReady:false, lastStep:-1 };
  const stepDuration=()=>60/state.bpm/4;
  const clamp=(v,min,max)=>Math.max(min,Math.min(max,v));
  const validBpm=value=>Number.isFinite(value)&&value>0&&Number.isFinite(60/value/4);
  const pitchAsset=p=>`noteblock_pitchs/${String(p).padStart(2,"0")}.png`;
  const pitchName=p=>`${PITCHES[p%12]}${3+Math.floor(p/12)}`;
  const instrument=id=>INSTRUMENTS.find(x=>x[0]===id)||INSTRUMENTS[0];
  const createTrack=()=>({id:crypto.randomUUID(),name:`Pattern ${String(state.tracks.length+1).padStart(2,"0")}`,notes:{},instruments:{}});
  for(let i=0;i<4;i++)state.tracks.push(createTrack());

  function audioContext(){if(!state.audio){const C=window.AudioContext||window.webkitAudioContext;if(C)state.audio=new C();}if(state.audio?.state==="suspended")state.audio.resume();return state.audio;}
  async function loadDecoder(){
    try{
      state.fsbModule=await import("https://esm.sh/bedrock-fsb");
      state.decoderReady=true;$("#decoderStatus").textContent="FSB ENGINE · READY";$("#decoderStatus").classList.add("ready");
      await Promise.all(INSTRUMENTS.map(ins=>loadInstrument(ins[0])));
      $("#decoderStatus").textContent=`FSB ENGINE · ${state.decoded.size}/${INSTRUMENTS.length} SAMPLES`;
      $("#decoderStatus").classList.add("ready");
    }catch(err){
      console.error("FSB decoder unavailable",err);
      $("#decoderStatus").textContent="FSB ENGINE · OFFLINE";
      $("#decoderStatus").title="Could not load bedrock-fsb from the CDN. Run through a local web server with internet access.";
      toast("FSB decoder could not load. Check your internet connection and run this site through localhost.");
    }
  }
  async function loadInstrument(id){
    if(state.decoded.has(id))return state.decoded.get(id);
    if(state.loading.has(id))return state.loading.get(id);
    const ins=instrument(id);
    const promise=(async()=>{
      try{
        const response=await fetch(`notes/${ins[3]}`);
        if(!response.ok)throw new Error(`HTTP ${response.status}: ${ins[3]}`);
        const bytes=new Uint8Array(await response.arrayBuffer());
        const bank=state.fsbModule.openFSB(bytes);
        if(!bank.streams?.length)throw new Error(`No streams in ${ins[3]}`);
        const pcm=bank.decode(0);
        const ctx=audioContext();
        const buffer=pcm.toAudioBuffer(ctx);
        state.decoded.set(id,buffer);
        return buffer;
      }catch(err){console.warn(`Could not decode ${ins[3]}`,err);return null;}
      finally{state.loading.delete(id);}
    })();
    state.loading.set(id,promise);return promise;
  }
  function playTone(pitch,instId,velocity=.72){
    const ctx=audioContext();if(!ctx)return;
    const ins=instrument(instId);
    const buffer=state.decoded.get(instId);
    if(!buffer){loadInstrument(instId).then(b=>{if(b)playTone(pitch,instId,velocity);});return;}
    const source=ctx.createBufferSource(),gain=ctx.createGain();
    source.buffer=buffer;
    // Minecraft's Note Block raises one semitone per pitch step, centered at pitch 12.
    source.playbackRate.value=Math.pow(2,(pitch-12)/12);
    gain.gain.value=velocity;
    source.connect(gain);gain.connect(ctx.destination);
    source.start();
  }
  function noteDescription(pitch,instId){
    const ins=instrument(instId),offset=ins[4]??0;
    if(offset===null)return "Percussion · unpitched";
    const midi=54+pitch+offset;
    const names=["C","C#","D","D#","E","F","F#","G","G#","A","A#","B"];
    return `${names[((midi%12)+12)%12]}${Math.floor(midi/12)-1}`;
  }
  function renderLabels(){
    $("#trackLabels").innerHTML="";
    state.tracks.forEach((tr,i)=>{
      const el=document.createElement("div");el.className="track-label";
      el.innerHTML=`<span class="track-index">CH ${String(i+1).padStart(2,"0")}</span><strong>${escapeHtml(tr.name)}</strong><small>PIANO ROLL<br>INSTRUMENT LANE</small><button class="remove-track" type="button" aria-label="Delete ${escapeHtml(tr.name)}" title="Delete track">×</button>`;
      el.querySelector(".remove-track").addEventListener("click",()=>removeTrack(tr.id));
      $("#trackLabels").append(el);
    });
  }
  function renderRuler(){
    state.windowStart=Math.min(state.windowStart,Math.max(0,state.steps-1));
    const ruler=$("#ruler"),end=Math.min(state.steps,state.windowStart+WINDOW_STEPS),visible=end-state.windowStart;ruler.innerHTML="";
    for(let i=Math.ceil(state.windowStart/4)*4;i<end;i+=4){const s=document.createElement("span");s.textContent=formatTime(i*stepDuration());ruler.append(s);}
    ruler.style.minWidth=`calc(var(--step-w) * ${visible})`;
    $("#timelineCanvas").style.setProperty("--steps",visible);
    $("#timelineCanvas").style.minWidth=`calc(var(--step-w) * ${visible})`;
    ruler.style.transform=`translateX(-${$("#timelineScroll").scrollLeft}px)`;
    $("#projectLength").textContent=formatTime(state.steps*stepDuration());
  }
  function renderTimeline(){
    renderLabels();renderRuler();const canvas=$("#timelineCanvas");canvas.innerHTML="";
    const end=Math.min(state.steps,state.windowStart+WINDOW_STEPS),visibleSteps=end-state.windowStart;
    state.tracks.forEach(tr=>{
      const row=document.createElement("div");row.className="track-row";row.dataset.track=tr.id;
      const noteLane=document.createElement("div");noteLane.className="lane note-lane";noteLane.dataset.lane="note";
      const instLane=document.createElement("div");instLane.className="lane instrument-lane";instLane.dataset.lane="instrument";
      noteLane.style.gridTemplateColumns=`repeat(${visibleSteps},var(--step-w))`;instLane.style.gridTemplateColumns=`repeat(${visibleSteps},var(--step-w))`;
      for(let step=state.windowStart;step<end;step++){noteLane.append(makeCell(tr,step,"note"));instLane.append(makeCell(tr,step,"instrument"));}
      row.append(noteLane,instLane);canvas.append(row);
    });
    const head=document.createElement("div");head.className="playhead";head.id="playhead";head.style.left="0";canvas.append(head);updatePlayhead();updateSelectionUI();scheduleLocalSave();
  }
  function ensureTimelineStep(step){
    if(step>=state.windowStart&&step<state.windowStart+WINDOW_STEPS)return;
    const shift=WINDOW_SHIFT,aligned=Math.max(0,Math.floor((step-WINDOW_STEPS/2)/shift)*shift);
    state.windowStart=aligned;renderTimeline();
    const scroller=$("#timelineScroll"),stepWidth=parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--step-w"));
    scroller.scrollLeft=Math.max(0,(step-state.windowStart)*stepWidth-scroller.clientWidth/2);renderRuler();
  }
  function makeCell(track,step,lane){
    const cell=document.createElement("div");cell.className="drop-cell";cell.dataset.track=track.id;cell.dataset.step=step;cell.dataset.lane=lane;
    const value=lane==="note"?track.notes[step]:track.instruments[step];
    if(value!==undefined&&value!==null){
      const block=document.createElement("div");block.className=`placed-block ${lane}`;block.draggable=true;
      block.dataset.track=track.id;block.dataset.step=step;block.dataset.lane=lane;
      if(lane==="note"){
        const instId=track.instruments[step]||"harp";
        block.innerHTML=`<img src="${pitchAsset(value)}" alt="Pitch ${value}"><span class="pitch-tag">${String(value).padStart(2,"0")} · ${pitchName(value)}</span><span class="remove-x">×</span>`;
        block.title=`Pitch ${String(value).padStart(2,"0")} · ${pitchName(value)} · ${noteDescription(value,instId)}`;
      }else{
        const ins=instrument(value);block.innerHTML=`<img src="instruments/${ins[2]}" alt="${ins[1]}"><span class="remove-x">×</span>`;block.title=ins[1];
      }
      block.addEventListener("click",e=>{
        e.stopPropagation();
        if(Date.now()<state.suppressClickUntil)return;
        if(state.selectedPalette){placePalette(track,step,lane);return;}
        if(e.ctrlKey||e.metaKey||e.shiftKey){toggleSelection(blockKey(track.id,lane,step));return;}
        if(lane==="note"){track.notes[step]=(track.notes[step]+1)%25;playTone(track.notes[step],track.instruments[step]||"harp");renderTimeline();}
        else playTone(track.notes[step]??12,value);
      });
      block.addEventListener("dblclick",e=>{
        e.preventDefault();e.stopPropagation();
        if(lane==="note")delete track.notes[step];else delete track.instruments[step];
        state.selection.delete(blockKey(track.id,lane,step));renderTimeline();
      });
      block.addEventListener("dragstart",e=>{e.dataTransfer.setData("application/x-instrumentalcraft",JSON.stringify({kind:"placed",track:track.id,step,lane}));e.dataTransfer.effectAllowed="move";});
      block.addEventListener("pointerdown",e=>{
        if(e.pointerType==="mouse")return;
        state.pointerDrag={track:track.id,step,lane,x:e.clientX,y:e.clientY,started:Date.now(),moved:false};
      });
      cell.append(block);
    }
    cell.addEventListener("click",()=>{if(state.selectedPalette)placePalette(track,step,lane);});
    cell.addEventListener("dragover",e=>{e.preventDefault();cell.classList.add("drag-over");});
    cell.addEventListener("dragleave",()=>cell.classList.remove("drag-over"));
    cell.addEventListener("drop",e=>{e.preventDefault();cell.classList.remove("drag-over");handleDrop(e,track,step,lane);});
    return cell;
  }
  function handleDrop(e,targetTrack,targetStep,targetLane){
    let payload;try{payload=JSON.parse(e.dataTransfer.getData("application/x-instrumentalcraft"));}catch{return;}
    if(payload.kind==="palette"){
      if(payload.type!==targetLane){toast(targetLane==="note"?"Place pitch blocks in the upper lane.":"Place instrument blocks in the lower lane.");return;}
      if(targetLane==="note"){targetTrack.notes[targetStep]=0;playTone(0,targetTrack.instruments[targetStep]||"harp",.5);}
      else{targetTrack.instruments[targetStep]=payload.id;if(targetTrack.notes[targetStep]!==undefined)playTone(targetTrack.notes[targetStep],payload.id,.5);}
    }else if(payload.kind==="placed"){
      const source=state.tracks.find(t=>t.id===payload.track);if(!source)return;
      const value=payload.lane==="note"?source.notes[payload.step]:source.instruments[payload.step];
      if(payload.lane==="note")delete source.notes[payload.step];else delete source.instruments[payload.step];
      if(payload.lane==="note")targetTrack.notes[targetStep]=value;else targetTrack.instruments[targetStep]=value;
    }
    state.selection.clear();
    renderTimeline();
  }
  const blockKey=(track,lane,step)=>`${track}:${lane}:${step}`;
  function updateSelectionUI(){
    $$(".placed-block").forEach(block=>block.classList.toggle("selected",state.selection.has(blockKey(block.dataset.track,block.dataset.lane,Number(block.dataset.step)))));
    const count=state.selection.size,button=$("#deleteSelectedBtn"),label=$("#selectionCount"),mode=$("#placementMode");
    if(button){button.disabled=!count;label.textContent=count?`${count} selected`:"No blocks selected";}
    if(mode)mode.textContent=state.selectedPalette?`Click a ${state.selectedPalette.type} lane to place · Esc to cancel`:"Click a library block to select it, then click the grid";
    $$(".library-item").forEach(item=>item.classList.toggle("selected",item.dataset.palette===JSON.stringify(state.selectedPalette)));
  }
  function toggleSelection(key){if(state.selection.has(key))state.selection.delete(key);else state.selection.add(key);updateSelectionUI();}
  function placePalette(track,step,lane){
    const item=state.selectedPalette;if(!item)return;
    if(item.type!==lane){toast(lane==="note"?"Choose an instrument lane for this block.":"Choose a note lane for this block.");return;}
    if(lane==="note"){track.notes[step]=item.id;playTone(item.id,track.instruments[step]||"harp",.5);}
    else{track.instruments[step]=item.id;if(track.notes[step]!==undefined)playTone(track.notes[step],item.id,.5);}
    state.selection.clear();
    renderTimeline();
  }
  function removeTrack(id){state.tracks=state.tracks.filter(track=>track.id!==id);state.selection=new Set([...state.selection].filter(key=>!key.startsWith(`${id}:`)));renderTimeline();}
  function removeSelected(){
    state.selection.forEach(key=>{const [trackId,lane,step]=key.split(":"),track=state.tracks.find(item=>item.id===trackId);if(!track)return;if(lane==="note")delete track.notes[step];else delete track.instruments[step];});
    state.selection.clear();renderTimeline();
  }
  document.addEventListener("pointermove",e=>{
    const drag=state.pointerDrag;if(!drag)return;
    if(Math.hypot(e.clientX-drag.x,e.clientY-drag.y)>10)drag.moved=true;
  });
  document.addEventListener("pointerup",e=>{
    const drag=state.pointerDrag;if(!drag)return;state.pointerDrag=null;
    if(!drag.moved){if(Date.now()-drag.started>450){state.suppressClickUntil=Date.now()+400;toggleSelection(blockKey(drag.track,drag.lane,drag.step));}return;}
    state.suppressClickUntil=Date.now()+400;
    const target=document.elementFromPoint(e.clientX,e.clientY)?.closest(".drop-cell");if(!target)return;
    if(target.dataset.lane!==drag.lane){toast(drag.lane==="note"?"Note blocks belong in the upper lane.":"Instrument blocks belong in the lower lane.");return;}
    const source=state.tracks.find(track=>track.id===drag.track),destination=state.tracks.find(track=>track.id===target.dataset.track);if(!source||!destination)return;
    const value=drag.lane==="note"?source.notes[drag.step]:source.instruments[drag.step];
    if(drag.lane==="note")delete source.notes[drag.step];else delete source.instruments[drag.step];
    const step=Number(target.dataset.step);if(drag.lane==="note")destination.notes[step]=value;else destination.instruments[step]=value;
    state.selection.clear();
    renderTimeline();
  });
  document.addEventListener("keydown",e=>{
    if(state.operationBusy)return;
    if((e.key==="Delete"||e.key==="Backspace")&&state.selection.size&&!/INPUT|TEXTAREA/.test(document.activeElement.tagName)){e.preventDefault();removeSelected();}
    if(e.key==="Escape"){state.selectedPalette=null;state.selection.clear();updateSelectionUI();closeActionMenus();}
  });
  document.addEventListener("contextmenu",e=>e.preventDefault());
  document.addEventListener("dragstart",e=>{if(e.target.closest("img"))e.preventDefault();},true);
  function renderLibrary(){
    const root=$("#libraryContent");root.innerHTML="";
    if(state.activeTab==="notes"){
      for(let p=0;p<25;p++){
        const item=document.createElement("div");item.className="library-item";item.draggable=true;item.dataset.palette=JSON.stringify({type:"note",id:p});
        item.innerHTML=`<img src="${pitchAsset(p)}" alt="${pitchName(p)}"><span class="library-name">${String(p).padStart(2,"0")} · ${pitchName(p)}</span>`;
        item.addEventListener("dragstart",e=>{e.dataTransfer.setData("application/x-instrumentalcraft",JSON.stringify({kind:"palette",type:"note",id:p}));e.dataTransfer.effectAllowed="copy";});
        item.addEventListener("click",()=>{state.selectedPalette=state.selectedPalette?.type==="note"&&state.selectedPalette.id===p?null:{type:"note",id:p};playTone(p,"harp",.7);updateSelectionUI();});root.append(item);
      }
    }else{
      INSTRUMENTS.forEach(ins=>{
        const item=document.createElement("div");item.className="library-item";item.draggable=true;item.dataset.palette=JSON.stringify({type:"instrument",id:ins[0]});
        item.innerHTML=`<img src="instruments/${ins[2]}" alt="${ins[1]}"><span class="library-name">${ins[1]}</span>`;
        item.addEventListener("dragstart",e=>{e.dataTransfer.setData("application/x-instrumentalcraft",JSON.stringify({kind:"palette",type:"instrument",id:ins[0]}));e.dataTransfer.effectAllowed="copy";});
        item.addEventListener("click",()=>{state.selectedPalette=state.selectedPalette?.type==="instrument"&&state.selectedPalette.id===ins[0]?null:{type:"instrument",id:ins[0]};playTone(12,ins[0],.7);updateSelectionUI();});root.append(item);
      });
    }
  }
  function updatePlayhead(){
    const head=$("#playhead");if(!head)return;
    const x=(Math.min(state.steps,state.elapsed/stepDuration())-state.windowStart)*parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--step-w"));
    head.style.left=`${x}px`;$("#timeDisplay").textContent=formatTime(state.elapsed);
    $("#meterFill").style.width=`${Math.min(100,state.elapsed/(state.steps*stepDuration())*100)}%`;
  }
  function formatTime(sec){const m=Math.floor(sec/60),s=Math.floor(sec%60),cs=Math.floor((sec%1)*100);return `${String(m).padStart(2,"0")}:${String(s).padStart(2,"0")}.${String(cs).padStart(2,"0")}`;}
  function tick(now){
    if(!state.playing)return;if(!state.lastFrame)state.lastFrame=now;
    const dt=(now-state.lastFrame)/1000;state.lastFrame=now;const before=Math.floor(state.elapsed/stepDuration());state.elapsed+=dt;
    const max=state.steps*stepDuration();
    if(state.elapsed>=max){state.elapsed=max;state.playing=false;$("#statusLabel").textContent="PLAYBACK COMPLETE";$("#playBtn").disabled=false;$("#pauseBtn").disabled=true;}
    else{
      const current=Math.floor(state.elapsed/stepDuration());
      if(current!==before){ensureTimelineStep(current);state.tracks.forEach(tr=>{const p=tr.notes[current],ins=tr.instruments[current];if(p!==undefined&&ins!==undefined)playTone(p,ins,.72);});}
      requestAnimationFrame(tick);
    }
    updatePlayhead();
  }
  function play(){if(state.playing)return;if(state.elapsed>=state.steps*stepDuration())state.elapsed=0;state.playing=true;state.lastFrame=0;$("#statusLabel").textContent="PLAYING";$("#playBtn").disabled=true;$("#pauseBtn").disabled=false;audioContext();requestAnimationFrame(tick);}
  function pause(){state.playing=false;$("#statusLabel").textContent="PAUSED";$("#playBtn").disabled=false;$("#pauseBtn").disabled=true;}
  function restart(){state.playing=false;state.elapsed=0;$("#playBtn").disabled=false;$("#pauseBtn").disabled=true;$("#statusLabel").textContent="READY TO CREATE";ensureTimelineStep(0);updatePlayhead();}
  function toast(msg){const el=$("#toast");el.textContent=msg;el.classList.add("show");clearTimeout(state.toastTimer);state.toastTimer=setTimeout(()=>el.classList.remove("show"),2600);}
  function restoreLocalProject(){
    try{
      const saved=localStorage.getItem(LOCAL_PROJECT_KEY);if(!saved){$("#saveStatus").textContent="AUTO-SAVE ON";return false;}
      const data=JSON.parse(saved);if(data.format!=="instrumentalcraft-project"||!Array.isArray(data.tracks))throw Error("Invalid saved project.");
      const tempo=Number(data.tempo),steps=Number(data.steps);state.bpm=validBpm(tempo)?tempo:89;state.steps=Number.isSafeInteger(steps)&&steps>0?steps:32;
      state.tracks=data.tracks.map((track,index)=>{
        const notes={},instruments={};
        Object.entries(track.notes||{}).forEach(([key,value])=>{const step=Number(key);if(Number.isSafeInteger(step)&&step>=0&&step<state.steps&&Number.isInteger(value)&&value>=0&&value<25)notes[step]=value;});
        Object.entries(track.instruments||{}).forEach(([key,value])=>{const step=Number(key);if(Number.isSafeInteger(step)&&step>=0&&step<state.steps&&INSTRUMENTS.some(item=>item[0]===value))instruments[step]=value;});
        return {id:crypto.randomUUID(),name:String(track.name||`Pattern ${index+1}`),notes,instruments};
      });
      if(!state.tracks.length)state.tracks.push(createTrack());state.windowStart=0;$("#bpmInput").value=state.bpm;$("#stepsInput").value=state.steps;$("#saveStatus").textContent="RESTORED";return true;
    }catch(error){console.warn("Could not restore local project",error);$("#saveStatus").textContent="SAVE ERROR";try{localStorage.removeItem(LOCAL_PROJECT_KEY);}catch{}return false;}
  }
  function scheduleLocalSave(){
    clearTimeout(state.saveTimer);$("#saveStatus").textContent="SAVING...";
    state.saveTimer=setTimeout(saveLocalProject,350);
  }
  function saveLocalProject(){
    try{
      const project={format:"instrumentalcraft-project",version:2,tempo:state.bpm,steps:state.steps,tracks:state.tracks};
      localStorage.setItem(LOCAL_PROJECT_KEY,JSON.stringify(project));$("#saveStatus").textContent="SAVED LOCALLY";
    }catch(error){console.warn("Could not save local project",error);$("#saveStatus").textContent="SAVE FULL";}
  }
  function yieldFrame(){return new Promise(resolve=>requestAnimationFrame(resolve));}
  function beginOperation(title,message){
    if(state.operationBusy)return false;state.operationBusy=true;clearTimeout(state.operationTimer);clearTimeout(state.saveTimer);
    const panel=$("#operationProgress");panel.hidden=false;panel.classList.remove("failed");$("#operationTitle").textContent=title;$("#operationMessage").textContent=message;
    $("#operationBar").removeAttribute("value");$("#operationPercent").textContent="";$("#importBtn").disabled=true;$("#exportBtn").disabled=true;$("#newProjectBtn").disabled=true;$("#resetProgressBtn").disabled=true;$("main").inert=true;return true;
  }
  function setProgress(value,message){
    const bar=$("#operationBar");bar.value=clamp(value,0,100);$("#operationPercent").textContent=`${Math.round(bar.value)}%`;
    if(message)$("#operationMessage").textContent=message;
  }
  function setIndeterminate(message){$("#operationBar").removeAttribute("value");$("#operationPercent").textContent="";if(message)$("#operationMessage").textContent=message;}
  function completeOperation(message){
    setProgress(100,message);$("#operationTitle").textContent="Complete";state.operationBusy=false;$("#importBtn").disabled=false;$("#exportBtn").disabled=false;$("#newProjectBtn").disabled=false;$("#resetProgressBtn").disabled=false;$("main").inert=false;
    scheduleLocalSave();state.operationTimer=setTimeout(()=>{$("#operationProgress").hidden=true;},1600);
  }
  function failOperation(error){
    const panel=$("#operationProgress");panel.classList.add("failed");$("#operationTitle").textContent="Could not complete";$("#operationMessage").textContent=error?.message||"An unexpected error occurred.";
    $("#operationPercent").textContent="";$("#operationBar").value=0;state.operationBusy=false;$("#importBtn").disabled=false;$("#exportBtn").disabled=false;$("#newProjectBtn").disabled=false;$("#resetProgressBtn").disabled=false;$("main").inert=false;
    state.operationTimer=setTimeout(()=>{panel.hidden=true;panel.classList.remove("failed");},5000);
  }
  function readJSONTextWithProgress(file){
    return new Promise((resolve,reject)=>{
      const reader=new FileReader();reader.onprogress=event=>{if(event.lengthComputable)setProgress(2+event.loaded/event.total*13,`Reading ${file.name} · ${Math.round(event.loaded/event.total*100)}%`);};
      reader.onerror=()=>reject(reader.error||Error("Could not read the selected file."));reader.onabort=()=>reject(Error("File reading was cancelled."));reader.onload=()=>resolve(reader.result);
      reader.readAsText(file);
    });
  }
  function escapeHtml(s){return String(s).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));}
  function toggleActionMenu(buttonSelector,menuSelector){
    const menu=$(menuSelector),open=menu.hidden;closeActionMenus();menu.hidden=!open;$(buttonSelector).setAttribute("aria-expanded",String(open));
  }
  function closeActionMenus(){
    $("#exportMenu").hidden=true;$("#exportBtn").setAttribute("aria-expanded","false");
  }
  function downloadBlob(blob,name){
    const url=URL.createObjectURL(blob),link=document.createElement("a");link.href=url;link.download=name;link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
  }
  async function exportJSON(){
    if(!beginOperation("Exporting project","Preparing JSON...") )return;
    try{
      await yieldFrame();setProgress(25,"Serializing project...");
      const project={format:"instrumentalcraft-project",version:2,tempo:state.bpm,steps:state.steps,tracks:state.tracks},json=JSON.stringify(project);
      setProgress(88,"Preparing download...");await yieldFrame();downloadBlob(new Blob([json],{type:"application/json"}),"instrumentalcraft-project.json");completeOperation("Project JSON exported.");toast("Project exported as JSON.");
    }catch(error){console.error("JSON export failed",error);failOperation(error);}
  }
  function writeMidiVar(value){
    const bytes=[value&127];while((value>>=7)>0)bytes.unshift((value&127)|128);return bytes;
  }
  function midiChunk(id,bytes){
    const length=bytes.length;return [...id].map(char=>char.charCodeAt(0)).concat([(length>>>24)&255,(length>>>16)&255,(length>>>8)&255,length&255],bytes);
  }
  async function exportMIDI(){
    if(!beginOperation("Exporting MIDI","Preparing note events...") )return;
    try{
      await yieldFrame();const ppq=480,stepTicks=ppq/4,tracks=[];
      const tempo=Math.round(60000000/state.bpm);if(tempo<1||tempo>0xffffff)throw Error("This tempo is outside the MIDI file format range.");
      const tempoBytes=[0x00,0xff,0x51,0x03,(tempo>>>16)&255,(tempo>>>8)&255,tempo&255,0x00,0xff,0x2f,0x00];tracks.push(midiChunk("MTrk",tempoBytes));
      for(let index=0;index<state.tracks.length;index++){
        const track=state.tracks[index],events=[{tick:0,order:0,bytes:[0xff,0x03,...writeMidiVar(track.name.length),...Array.from(track.name,char=>char.charCodeAt(0)&127)]}],steps=Object.keys(track.notes).map(Number).sort((a,b)=>a-b);
        for(let item=0;item<steps.length;item++){
          const step=steps[item],pitch=track.notes[step],instrumentId=track.instruments[step];if(pitch===undefined||instrumentId===undefined)continue;
          const offset=instrument(instrumentId)[4],percussion=offset===null,drumNotes={bass_drum:36,snare:38,hi_hat:42};
          const midi=percussion?drumNotes[instrumentId]??38:clamp(54+pitch+offset,0,127),channel=percussion?9:0,start=step*stepTicks;
          events.push({tick:start,order:1,bytes:[0x90|channel,midi,96]},{tick:start+stepTicks-12,order:0,bytes:[0x80|channel,midi,0]});
          if(item%1000===999){setProgress(10+index/Math.max(1,state.tracks.length)*45+item/steps.length*10,`Collecting notes · track ${index+1}/${state.tracks.length}`);await yieldFrame();}
        }
        setProgress(55+index/Math.max(1,state.tracks.length)*5,`Sorting MIDI events · track ${index+1}/${state.tracks.length}`);await yieldFrame();events.sort((a,b)=>a.tick-b.tick||a.order-b.order);let previous=0,bytes=[];
        for(let eventIndex=0;eventIndex<events.length;eventIndex++){
          const event=events[eventIndex],delta=event.tick-previous;if(delta>0x0fffffff)throw Error("A note gap exceeds the MIDI file format range.");
          bytes.push(...writeMidiVar(delta),...event.bytes);previous=event.tick;
          if(eventIndex%2000===1999){setProgress(60+index/Math.max(1,state.tracks.length)*25+eventIndex/events.length*5,`Encoding MIDI events · track ${index+1}/${state.tracks.length}`);await yieldFrame();}
        }
        bytes.push(0,0xff,0x2f,0);tracks.push(midiChunk("MTrk",bytes));
        setProgress(60+index/state.tracks.length*25,`Encoding MIDI tracks · ${index+1}/${state.tracks.length}`);await yieldFrame();
      }
      if(tracks.length>65535)throw Error("The MIDI format supports up to 65,535 tracks per file.");
      const header=[0x00,0x01,(tracks.length>>>8)&255,tracks.length&255,(ppq>>>8)&255,ppq&255],chunks=[midiChunk("MThd",header),...tracks];
      setProgress(90,"Preparing MIDI download...");await yieldFrame();const total=chunks.reduce((sum,chunk)=>sum+chunk.length,0),joined=new Uint8Array(total);let offset=0;
      chunks.forEach(chunk=>{joined.set(chunk,offset);offset+=chunk.length;});downloadBlob(new Blob([joined],{type:"audio/midi"}),"instrumentalcraft.mid");completeOperation("MIDI exported.");toast("MIDI exported.");
    }catch(error){console.error("MIDI export failed",error);failOperation(error);}
  }
  async function exportWAV(){
    if(!beginOperation("Exporting WAV","Checking audio samples..."))return;
    try{
      const used=[...new Set(state.tracks.flatMap(track=>Object.keys(track.notes).filter(step=>track.instruments[step]!==undefined).map(step=>track.instruments[step])))];
      for(let index=0;index<used.length;index++){setProgress(5+index/Math.max(1,used.length)*20,`Loading sound ${index+1}/${used.length}...`);await loadInstrument(used[index]);await yieldFrame();}
      if(used.some(id=>!state.decoded.has(id)))throw Error("Sound samples are still unavailable. Check the decoder status and try again.");
      setProgress(28,"Mixing samples directly...");await yieldFrame();
      const sampleRate=22050,notes=state.tracks.flatMap(track=>Object.keys(track.notes).filter(step=>track.instruments[step]!==undefined).map(step=>({track,step:Number(step)})));
      const lastStep=notes.reduce((last,note)=>Math.max(last,note.step),-1),duration=(lastStep+1)*stepDuration()+2,frames=Math.ceil(duration*sampleRate);
      if(frames*2>0xffffffd0)throw Error("This WAV would exceed the 4 GB RIFF file limit.");
      const mixed=new Float32Array(frames);
      for(let index=0;index<notes.length;index++){
        const {track,step}=notes[index],instrumentId=track.instruments[step],audioBuffer=state.decoded.get(instrumentId);if(audioBuffer){
          const ratio=Math.pow(2,(track.notes[step]-12)/12),start=Math.floor(step*stepDuration()*sampleRate),channels=Array.from({length:audioBuffer.numberOfChannels},(_,channel)=>audioBuffer.getChannelData(channel)),increment=audioBuffer.sampleRate*ratio/sampleRate;
          const length=Math.min(frames-start,Math.ceil(audioBuffer.length/increment));
          for(let base=0;base<length;base+=32768){const end=Math.min(length,base+32768);for(let frame=base;frame<end;frame++){
              const position=frame*increment,sourceIndex=Math.floor(position),fraction=position-sourceIndex;let sample=0;
              for(const channel of channels){const next=Math.min(channel.length-1,sourceIndex+1);sample+=channel[sourceIndex]+(channel[next]-channel[sourceIndex])*fraction;}
              mixed[start+frame]+=sample/channels.length*.72;
            }
            setProgress(28+index/Math.max(1,notes.length)*44+end/Math.max(1,length)*8,`Mixing sample ${index+1}/${notes.length}...`);await yieldFrame();
          }
        }
      }
      setProgress(82,"Encoding WAV file...");await yieldFrame();
      const channels=1,samples=mixed.length,buffer=new ArrayBuffer(44+samples*2),view=new DataView(buffer),channelData=mixed;
      const writeString=(offset,text)=>{for(let i=0;i<text.length;i++)view.setUint8(offset+i,text.charCodeAt(i));};
      writeString(0,"RIFF");view.setUint32(4,36+samples*2,true);writeString(8,"WAVE");writeString(12,"fmt ");view.setUint32(16,16,true);view.setUint16(20,1,true);view.setUint16(22,channels,true);view.setUint32(24,sampleRate,true);view.setUint32(28,sampleRate*2,true);view.setUint16(32,2,true);view.setUint16(34,16,true);writeString(36,"data");view.setUint32(40,samples*2,true);
      let offset=44;for(let base=0;base<samples;base+=32768){const end=Math.min(samples,base+32768);for(let frame=base;frame<end;frame++){const sample=clamp(channelData[frame],-1,1);view.setInt16(offset,sample<0?sample*32768:sample*32767,true);offset+=2;}
        setProgress(82+end/samples*14,`Encoding WAV · ${Math.round(end/samples*100)}%`);await yieldFrame();}
      setProgress(96,"Preparing WAV download...");downloadBlob(new Blob([buffer],{type:"audio/wav"}),"instrumentalcraft.wav");completeOperation("WAV exported.");toast("WAV rendered and exported.");
    }catch(error){console.error("WAV export failed",error);failOperation(error);}
  }
  async function importJSON(file){
    if(!beginOperation("Importing project",`Reading ${file.name}...`))return;
    try{
      const source=await readJSONTextWithProgress(file);setProgress(70,"Validating project data...");await yieldFrame();
      const data=JSON.parse(source);if(data.format!=="instrumentalcraft-project"||!Array.isArray(data.tracks))throw Error("Invalid InstrumentalCraft project file.");
      const tempo=Number(data.tempo),steps=Number(data.steps);state.bpm=validBpm(tempo)?tempo:89;state.steps=Number.isSafeInteger(steps)&&steps>0?steps:32;state.windowStart=0;state.tracks=[];
      for(let index=0;index<data.tracks.length;index++){
        const track=data.tracks[index],base=72+index/Math.max(1,data.tracks.length)*18,span=18/Math.max(1,data.tracks.length);
        const notes=await cleanMap(track.notes,"note",state.steps,value=>setProgress(base+value*span*.45,`Filtering note blocks · ${index+1}/${data.tracks.length}`));
        const instruments=await cleanMap(track.instruments,"instrument",state.steps,value=>setProgress(base+span*(.45+value*.45),`Filtering instruments · ${index+1}/${data.tracks.length}`));
        state.tracks.push({id:crypto.randomUUID(),name:String(track.name||`Pattern ${index+1}`),notes,instruments});
        setProgress(72+index/Math.max(1,data.tracks.length)*18,`Loading track data · ${index+1}/${data.tracks.length}`);await yieldFrame();
      }
      if(!state.tracks.length)state.tracks.push(createTrack());$("#bpmInput").value=state.bpm;$("#stepsInput").value=state.steps;restart();setProgress(94,"Rendering imported arrangement...");await yieldFrame();renderTimeline();completeOperation("Project imported successfully.");toast("Project imported successfully.");
    }catch(error){console.error("Project import failed",error);failOperation(error);}
  }
  async function cleanMap(map,type,limit,onProgress=()=>{}){
    const out={};if(!map||typeof map!=="object")return out;const entries=Object.entries(map);
    for(let index=0;index<entries.length;index++){
      const [key,value]=entries[index],step=Number(key);if(Number.isSafeInteger(step)&&step>=0&&step<limit){if(type==="note"&&Number.isInteger(value)&&value>=0&&value<25)out[step]=value;if(type==="instrument"&&INSTRUMENTS.some(item=>item[0]===value))out[step]=value;}
      if(index%10000===9999){onProgress(index/entries.length);await yieldFrame();}
    }
    onProgress(1);return out;
  }
  function removeByDrop(e){const payload=JSON.parse(e.dataTransfer.getData("application/x-instrumentalcraft")||"null");if(!payload||payload.kind!=="placed")return;const tr=state.tracks.find(t=>t.id===payload.track);if(!tr)return;if(payload.lane==="note")delete tr.notes[payload.step];else delete tr.instruments[payload.step];state.selection.clear();renderTimeline();}
  $("#libraryContent").addEventListener("dragover",e=>e.preventDefault());
  $("#libraryContent").addEventListener("drop",e=>{e.preventDefault();try{removeByDrop(e);}catch{}});
  $("#deleteSelectedBtn").addEventListener("click",removeSelected);
  $("#addTrackBtn").addEventListener("click",()=>{state.tracks.push(createTrack());renderTimeline();});
  $("#playBtn").addEventListener("click",play);$("#pauseBtn").addEventListener("click",pause);$("#restartBtn").addEventListener("click",restart);
  $("#bpmInput").addEventListener("change",e=>{const value=Number(e.target.value);if(validBpm(value))state.bpm=value;else e.target.value=state.bpm;renderRuler();updatePlayhead();scheduleLocalSave();});
  $("#stepsInput").addEventListener("change",e=>{const value=Number(e.target.value);if(Number.isSafeInteger(value)&&value>0)state.steps=value;else e.target.value=state.steps;state.tracks.forEach(t=>{Object.keys(t.notes).forEach(k=>{if(+k>=state.steps)delete t.notes[k]});Object.keys(t.instruments).forEach(k=>{if(+k>=state.steps)delete t.instruments[k]});});restart();renderTimeline();});
  $("#timelineScroll").addEventListener("scroll",e=>{
    const scroller=e.currentTarget,stepWidth=parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--step-w")),shiftPixels=WINDOW_SHIFT*stepWidth;
    $("#ruler").style.transform=`translateX(-${scroller.scrollLeft}px)`;
    if(scroller.scrollLeft>shiftPixels*1.5&&state.windowStart+WINDOW_STEPS<state.steps){state.windowStart+=WINDOW_SHIFT;renderTimeline();scroller.scrollLeft-=shiftPixels;renderRuler();}
    else if(scroller.scrollLeft<shiftPixels/2&&state.windowStart>0){state.windowStart=Math.max(0,state.windowStart-WINDOW_SHIFT);renderTimeline();scroller.scrollLeft+=shiftPixels;renderRuler();}
  });
  $$(".stepper button").forEach(b=>b.addEventListener("click",()=>{const input=$("#"+b.dataset.target);input.value=Number(input.value)+Number(b.dataset.step);input.dispatchEvent(new Event("change"));}));
  $$(".tab").forEach(tab=>tab.addEventListener("click",()=>{$$(".tab").forEach(t=>t.classList.toggle("active",t===tab));state.activeTab=tab.dataset.tab;renderLibrary();}));
  $$("[data-export]").forEach(option=>option.addEventListener("click",()=>{
    closeActionMenus();if(option.dataset.export==="json")exportJSON();else if(option.dataset.export==="midi")exportMIDI();else exportWAV();
  }));
  $("#importBtn").addEventListener("click",()=>$("#importJsonFile").click());
  $("#importJsonFile").addEventListener("change",e=>{if(e.target.files[0])importJSON(e.target.files[0]);e.target.value="";});
  $("#exportBtn").addEventListener("click",()=>toggleActionMenu("#exportBtn","#exportMenu"));
  document.addEventListener("click",e=>{if(!e.target.closest(".menu-wrap"))closeActionMenus();});
  $("#helpBtn").addEventListener("click",()=>$("#helpModal").classList.add("open"));$("#closeHelp").addEventListener("click",()=>$("#helpModal").classList.remove("open"));$("#helpModal").addEventListener("click",e=>{if(e.target.id==="helpModal")e.currentTarget.classList.remove("open");});
  $("#newProjectBtn").addEventListener("click",()=>{if(!confirm("Start a new project? Your current arrangement will be cleared."))return;state.tracks=[];for(let i=0;i<4;i++)state.tracks.push(createTrack());state.bpm=89;state.steps=32;state.windowStart=0;$("#bpmInput").value=89;$("#stepsInput").value=32;restart();renderTimeline();});
  $("#resetProgressBtn").addEventListener("click",()=>{
    if(!confirm("Reset all saved progress? This permanently deletes the locally saved project and starts a fresh arrangement."))return;
    clearTimeout(state.saveTimer);try{localStorage.removeItem(LOCAL_PROJECT_KEY);}catch(error){console.warn("Could not clear local project",error);}
    state.tracks=[];for(let index=0;index<4;index++)state.tracks.push(createTrack());state.bpm=89;state.steps=32;state.windowStart=0;state.elapsed=0;state.selection.clear();state.selectedPalette=null;
    $("#bpmInput").value=89;$("#stepsInput").value=32;$("#saveStatus").textContent="RESET";restart();renderTimeline();renderLibrary();toast("Saved progress reset.");
  });
  window.addEventListener("pagehide",()=>{clearTimeout(state.saveTimer);saveLocalProject();});
  restoreLocalProject();$("#pauseBtn").disabled=true;renderTimeline();renderLibrary();updatePlayhead();loadDecoder();
})();