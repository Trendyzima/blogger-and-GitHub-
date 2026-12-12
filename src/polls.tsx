import React from "react";
export type TestagramPoll={id:string;postKey:string;question:string;endsAt:number;ended:boolean;totalVotes:number;myVote:string|null;options:Array<{id:string;text:string;votes:number;position:number}>};
type Props={poll:TestagramPoll;signedIn:boolean;onSignIn:()=>void;onVote:(pollId:string,optionId:string)=>Promise<void>;busy:boolean};
function remainingLabel(milliseconds:number){
 const seconds=Math.max(0,Math.ceil(milliseconds/1000));
 if(seconds<=0)return "Closing";
 const days=Math.floor(seconds/86400),hours=Math.floor(seconds%86400/3600),minutes=Math.floor(seconds%3600/60);
 if(days)return "Closes in "+days+"d "+(hours?hours+"h":"");
 if(hours)return "Closes in "+hours+"h "+(minutes?minutes+"m":"");
 return "Closes in "+Math.max(1,minutes)+"m";
}
export function PollCard({poll,signedIn,onSignIn,onVote,busy}:Props){
 const [selected,setSelected]=React.useState(poll.myVote||"");
 const [now,setNow]=React.useState(()=>Date.now());
 React.useEffect(()=>setSelected(poll.myVote||""),[poll.myVote]);
 React.useEffect(()=>{
  if(poll.ended||poll.endsAt*1000<=Date.now())return;
  const remaining=Math.max(0,poll.endsAt*1000-Date.now());
  const expiryTimer=window.setTimeout(()=>setNow(Date.now()),Math.min(remaining,2147483647));
  const timer=window.setInterval(()=>setNow(Date.now()),15000);
  return()=>{window.clearTimeout(expiryTimer);window.clearInterval(timer)};
 },[poll.id,poll.endsAt,poll.ended]);
 const ended=poll.ended||poll.endsAt*1000<=now;
 const resultsVisible=!!poll.myVote||ended;
 return <section className="testagram-poll" aria-label="Poll" data-poll-ends-at={poll.endsAt}>
  <div className="poll-heading"><b>{poll.question}</b><span>{ended?"Poll closed":"Poll"}</span></div>
  <div className="poll-options">{poll.options.map(option=>{const percent=poll.totalVotes?Math.round(option.votes/poll.totalVotes*100):0;return <button type="button" key={option.id} className={"poll-option"+(selected===option.id?" selected":"")} onClick={()=>setSelected(option.id)} aria-pressed={selected===option.id} disabled={ended||busy}><span className="poll-option-copy">{option.text}</span>{resultsVisible&&<><span className="poll-option-percent">{percent}%</span><i className="poll-progress" style={{width:percent+"%"}}/></>}</button>})}</div>
  {!ended&&<button className="poll-vote-button" onClick={()=>{if(!signedIn){onSignIn();return}if(selected)void onVote(poll.id,selected)}} disabled={busy||!selected}>{busy?"Saving vote…":poll.myVote?"Update vote":"Vote"}</button>}
  <small className="poll-meta">{poll.totalVotes.toLocaleString()} {poll.totalVotes===1?"vote":"votes"} · {ended?"Voting ended":remainingLabel(poll.endsAt*1000-now)+" · "+new Date(poll.endsAt*1000).toLocaleString()}</small>
 </section>;
}
