"use client";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { ArrowRight, Check, ChevronDown, Compass } from "lucide-react";
import { ONBOARDING_KEY } from "@/lib/onboarding";
const STEPS = [
 {id:"1",title:"Look at the market",detail:"Open a chart and inspect an instrument.",href:"/markets",cta:"Open Markets"},
 {id:"2",title:"Compare instruments",detail:"Compare at least two instruments in Research Lab.",href:"/research-lab",cta:"Open Research Lab"},
 {id:"3",title:"Pick a strategy",detail:"Choose a strategy and review its rules.",href:"/strategy-builder",cta:"Open Strategy Builder"},
 {id:"4",title:"Run a backtest",detail:"Run a strategy over historical prices.",href:"/backtesting",cta:"Open Backtesting"},
 {id:"5",title:"Check the risk",detail:"Open risk analytics for a saved backtest.",href:"/risk-analytics",cta:"Open Risk Analytics"},
 {id:"6",title:"See the market state",detail:"Load regime analysis for an instrument.",href:"/regime-explorer",cta:"Open Regime Explorer"},
 {id:"7",title:"Stress-test it",detail:"Run an experiment across strategies or parameters.",href:"/experiments",cta:"Open Experiments"}
];
export function OnboardingCompanion() {
 const [completed,setCompleted]=useState<string[]>([]),[open,setOpen]=useState(false),[dismissed,setDismissed]=useState(false),[mounted,setMounted]=useState(false);
 useEffect(()=>{const read=()=>{try{const v:unknown=JSON.parse(localStorage.getItem(ONBOARDING_KEY)??"[]");setCompleted(Array.isArray(v)?v.filter((x):x is string=>typeof x==="string"):[])}catch{setCompleted([])}};read();setMounted(true);window.addEventListener("storage",read);window.addEventListener("veyra:onboarding-updated",read);return()=>{window.removeEventListener("storage",read);window.removeEventListener("veyra:onboarding-updated",read)}},[]);
 const next=useMemo(()=>STEPS.find(s=>!completed.includes(s.id)),[completed]),count=completed.length,done=count===STEPS.length;
 if(!mounted||dismissed)return null;
 return <div className="fixed bottom-4 right-4 z-[60] w-[min(360px,calc(100vw-2rem))]">
 {open?<section aria-label="Getting started companion" className="glass-strong overflow-hidden rounded-3xl border border-border shadow-2xl">
 <div className="flex items-start justify-between gap-3 border-b border-border p-4"><div className="flex items-center gap-3"><span className="flex size-10 items-center justify-center rounded-2xl bg-ink text-ink-foreground"><Compass className="size-5"/></span><div><p className="text-xs font-semibold uppercase tracking-[0.16em] text-muted">Veyra · Getting started</p><p className="text-sm font-semibold">{done?"Workspace tour complete":`${count} of 7 steps complete`}</p></div></div><button type="button" onClick={()=>setOpen(false)} aria-label="Collapse onboarding" className="rounded-full p-2 text-muted hover:bg-foreground/10"><ChevronDown className="size-4"/></button></div>
 <div className="px-4 pt-3"><div className="h-1.5 overflow-hidden rounded-full bg-foreground/10"><div className="h-full rounded-full bg-foreground transition-all" style={{width:`${count/7*100}%`}}/></div></div>
 <ol className="space-y-1 p-3">{STEPS.map(s=>{const yes=completed.includes(s.id),isNext=next?.id===s.id;return <li key={s.id} className={`flex items-center gap-3 rounded-2xl px-3 py-2 ${isNext?"bg-foreground/8":""}`}><span className={`flex size-7 shrink-0 items-center justify-center rounded-full text-xs ${yes?"bg-positive/15 text-positive":"bg-foreground/8 text-muted"}`}>{yes?<Check className="size-4"/>:s.id}</span><div className="min-w-0 flex-1"><p className={`text-sm font-medium ${yes?"text-muted line-through":""}`}>{s.title}</p>{isNext&&<p className="text-xs text-muted">{s.detail}</p>}</div>{isNext&&<span className="rounded-full bg-foreground/10 px-2 py-1 text-[10px] font-semibold uppercase">Next</span>}</li>})}</ol>
 <div className="flex items-center justify-between gap-3 border-t border-border p-4"><button type="button" onClick={()=>setDismissed(true)} className="text-xs text-muted hover:text-foreground">Hide guide</button>{next?<Link href={next.href} onClick={()=>setOpen(false)} className="inline-flex items-center gap-2 rounded-full bg-ink px-4 py-2.5 text-xs font-semibold text-ink-foreground hover:opacity-90">{next.cta}<ArrowRight className="size-3.5"/></Link>:<span className="text-sm font-semibold text-positive">You're all set.</span>}</div><p className="px-4 pb-3 text-[10px] text-muted">Saved in this browser. Steps complete after successful actions.</p>
 </section>:<button type="button" onClick={()=>setOpen(true)} className="glass-strong ml-auto flex items-center gap-3 rounded-full border border-border px-4 py-3 shadow-xl transition hover:-translate-y-0.5"><span className="flex size-8 items-center justify-center rounded-full bg-ink text-ink-foreground"><Compass className="size-4"/></span><span className="text-left"><span className="block text-xs font-semibold">Getting started</span><span className="block text-[10px] text-muted">{done?"All steps complete":`${count}/7 complete · Continue`}</span></span><span className="ml-1 h-1.5 w-10 overflow-hidden rounded-full bg-foreground/10"><span className="block h-full rounded-full bg-foreground" style={{width:`${count/7*100}%`}}/></span></button>}
 </div>;
}
