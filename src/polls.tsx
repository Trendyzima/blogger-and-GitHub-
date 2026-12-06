import React from "react";
export type TestagramPoll={id:string;postKey:string;question:string;endsAt:number;ended:boolean;totalVotes:number;myVote:string|null;options:Array<{id:string;text:string;votes:number;position:number}>};
type Props={poll:TestagramPoll;signedIn:boolean;onSignIn:()=>void;onVote:(pollId:string,optionId:string)=>Promise<void>;busy:boolean};
export function PollCard({poll,signedIn,onSignIn,onVote,busy}:Props){
 const [selected,setSelected]=React.useState(poll.myVote||"");
 React.useEffect(()=>setSelected(poll.myVote||""),[poll.myVote]);
 const resultsVisible=!!poll.myVote||poll.ended;
 return <section className="testagram-poll" aria-label="Poll">
  <div className="poll-heading"><b>{poll.question}</b><span>{poll.ended?"Poll closed":"Poll"}</span></div>
  <div className="poll-options">{poll.options.map(option=>{const percent=poll.totalVotes?Math.round(option.votes/poll.totalVotes*100):0;return <button type="button" key={option.id} className={"poll-option"+(selected===option.id?" selected":"")} onClick={()=>setSelected(option.id)} aria-pressed={selected===option.id} disabled={poll.ended||busy}><span className="poll-option-copy">{option.text}</span>{resultsVisible&&<><span className="poll-option-percent">{percent}%</span><i className="poll-progress" style={{width:percent+"%"}}/></>}</button>})}</div>
  {!poll.ended&&<button className="poll-vote-button" onClick={()=>{if(!signedIn){onSignIn();return}if(selected)void onVote(poll.id,selected)}} disabled={busy||!selected}>{busy?"Saving vote…":poll.myVote?"Update vote":"Vote"}</button>}
  <small className="poll-meta">{poll.totalVotes.toLocaleString()} {poll.totalVotes===1?"vote":"votes"} · {poll.ended?"Voting ended":"Ends "+new Date(poll.endsAt*1000).toLocaleString()}</small>
 </section>;
}
