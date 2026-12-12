import React from "react";
export type EngagementIconName="reply"|"like"|"repost"|"bookmark"|"quote"|"share";
const paths:Record<EngagementIconName,string>={
 reply:"M20.25 11.75a7.75 7.75 0 0 1-8 7.75 8.6 8.6 0 0 1-4.1-1.03L3.5 20l1.45-4.02A7.4 7.4 0 0 1 4.25 12c0-4.28 3.58-7.75 8-7.75s8 3.37 8 7.5Z",
 like:"M20.8 8.8c0 5.1-8.8 10.2-8.8 10.2S3.2 13.9 3.2 8.8A4.55 4.55 0 0 1 12 6.5a4.55 4.55 0 0 1 8.8 2.3Z",
 repost:"m7 7 3-3 3 3M10 4v11a4 4 0 0 0 4 4h3M17 17l-3 3 3 3M14 20V9a4 4 0 0 0-4-4H7",
 bookmark:"M6.5 4.75h11a1 1 0 0 1 1 1v14l-6.5-4-6.5 4v-14a1 1 0 0 1 1-1Z",
 quote:"M9.5 10H5.75A2.75 2.75 0 0 0 3 12.75v2.5A2.75 2.75 0 0 0 5.75 18H8a2 2 0 0 0 2-2v-6Zm11 0h-3.75A2.75 2.75 0 0 0 14 12.75v2.5A2.75 2.75 0 0 0 16.75 18H19a2 2 0 0 0 2-2v-6Z",
 share:"M12 16V3m0 0L7 8m5-5 5 5M5 13v6a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6"
};
export function EngagementIcon({name,className="post-action-icon",filled=false}:{name:EngagementIconName;className?:string;filled?:boolean}){
 return <svg className={className} viewBox="0 0 24 24" aria-hidden="true"><path d={paths[name]} fill={filled?"currentColor":"none"}/></svg>;
}
