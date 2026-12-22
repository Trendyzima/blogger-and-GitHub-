import React from "react";
import "./direct-messages.css";

type Conversation = {id:string;user_id:string;sender_id:string;recipient_id:string;body:string;created_at:string;display_name:string;avatar_url:string|null;unread_count:number};
type ThreadMessage = {id:string;sender_id:string;recipient_id:string;body:string;created_at:string;read_at:string|null};
type MessageMember = {id:string;display_name:string;avatar_url:string|null;username:string|null;bio:string};
type Props = {
  signedIn: boolean;
  accountUser: {id:string}|null;
  accountKey: string;
  messages: Conversation[];
  messagesLoading: boolean;
  messageRecipient: string;
  messageMembers: MessageMember[];
  memberSearch: string;
  threadMessages: ThreadMessage[];
  messageDraft: string;
  onSignIn: () => void;
  onMemberSearchChange: (value:string) => void;
  onSearchMembers: (event:React.FormEvent<HTMLFormElement>) => void;
  onOpenConversation: (id:string) => void;
  onBackToInbox: () => void;
  onMessageDraftChange: (value:string) => void;
  onSendMessage: (event:React.FormEvent<HTMLFormElement>) => void;
  renderMessageBody: (body:string) => React.ReactNode;
  renderMessageBody: (body:string) => React.ReactNode;
  timeAgo: (value:string) => string;
};

export function DirectMessages(props:Props){
 const {signedIn,accountUser,accountKey,messages,messagesLoading,messageRecipient,messageMembers,memberSearch,threadMessages,messageDraft,onSignIn,onMemberSearchChange,onSearchMembers,onOpenConversation,onBackToInbox,onMessageDraftChange,onSendMessage,timeAgo}=props;
 const [conversationQuery,setConversationQuery]=React.useState("");
 const [conversationFilter,setConversationFilter]=React.useState<"all"|"unread">("all");
 React.useEffect(()=>{setConversationQuery("");setConversationFilter("all")},[accountKey]);
 const visibleConversations=messages.filter(message=>{const term=conversationQuery.trim().toLowerCase();const matchesText=!term||message.display_name.toLowerCase().includes(term);return matchesText&&(conversationFilter==="all"||Number(message.unread_count)>0)});
 return <section className={"dm-layout" + (messageRecipient ? " has-active-thread" : "")}><div className="dm-inbox">{!signedIn&&<div className="dm-login-prompt"><b>Private messaging</b><p>Sign in with your Testagram account to find members and send private messages.</p><button onClick={onSignIn}>Sign in</button></div>}<div className="stories-heading"><b>Direct messages</b><span>{messages.reduce((count,message)=>count+Number(message.unread_count||0),0)} unread</span></div><div className="dm-inbox-filter"><label><span>Search conversations</span><input type="search" value={conversationQuery} onChange={event=>setConversationQuery(event.currentTarget.value)} placeholder="Find a conversation or message…" aria-label="Search conversations"/></label><label><span>Show conversations</span><select value={conversationFilter} onChange={event=>setConversationFilter(event.currentTarget.value as typeof conversationFilter)} aria-label="Filter conversations"><option value="all">All conversations</option><option value="unread">Unread only</option></select></label><small>{visibleConversations.length} of {messages.length} conversations</small></div><form className="dm-search" onSubmit={onSearchMembers}><input value={memberSearch} onChange={event=>onMemberSearchChange(event.currentTarget.value)} placeholder="Find a Testagram member…" minLength={2} disabled={!signedIn}/><button type="submit" disabled={!signedIn}>Find</button></form>{messageMembers.length>0&&!messageRecipient&&<div className="dm-member-results">{messageMembers.map(member=><button key={member.id} onClick={()=>onOpenConversation(member.id)}>{member.avatar_url?<img src={member.avatar_url} alt=""/>:<i>{member.display_name.slice(0,1)}</i>}<span><b>{member.display_name}</b><small>@{member.username||"member"}</small></span><em>Message</em></button>)}</div>}{messagesLoading?<p className="panel-empty">Loading your inbox…</p>:visibleConversations.length?visibleConversations.map(message=><button className={"dm-conversation"+(messageRecipient===message.user_id?" selected":"")} key={message.user_id} onClick={()=>onOpenConversation(message.user_id)}>{message.avatar_url?<img src={message.avatar_url} alt=""/>:<i>{message.display_name.slice(0,1)}</i>}<span><b>{message.display_name}</b><small>Message content hidden until secure messaging is verified.</small><time>{timeAgo(message.created_at)}</time></span>{message.unread_count>0&&<em>{message.unread_count}</em>}</button>):messages.length?<div className="dm-conversation-empty"><b>No matching conversations</b><p>Try another member name or message phrase.</p><button type="button" onClick={()=>{setConversationQuery("");setConversationFilter("all")}}>Clear filters</button></div>:<p className="panel-empty">No conversations yet. Search for a Testagram member to start a private conversation.</p>}</div><div className="dm-thread">{messageRecipient?<><header><button className="back-link dm-back" onClick={onBackToInbox}>← Inbox</button><b>{messages.find(message=>message.user_id===messageRecipient)?.display_name||messageMembers.find(member=>member.id===messageRecipient)?.display_name||"Private conversation"}</b><small>Message history is protected · secure sending is not ready</small></header><div className="dm-thread-list">{threadMessages.length?threadMessages.map(message=><article className={"dm-bubble"+(message.sender_id===accountUser?.id?" own":"")} key={message.id}><p>{message.deleted_at?"Message deleted":"Message unavailable until secure messaging is verified."}</p><small>{timeAgo(message.created_at)}{message.sender_id===accountUser?.id&&message.read_at?" · Read":""}</small></article>):<p className="panel-empty">This is the beginning of your conversation.</p>}</div><form className="dm-compose dm-compose-disabled" onSubmit={onSendMessage}><textarea value={messageDraft} onChange={event=>onMessageDraftChange(event.currentTarget.value)} placeholder="Secure messaging will be available after device verification…" maxLength={4000} rows={2} disabled aria-label="Secure messaging is not yet available"/><button type="submit" disabled>Secure messaging unavailable</button></form></>:<div className="dm-empty"><span>✉</span><h3>Your private conversations</h3><p>Choose a conversation or find another Testagram member to send a message.</p></div>}</div></section>;
}
