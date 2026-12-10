export type BrokerMode="preview"|"live"|"disabled";
export function brokerMode(environment:string|undefined,release:string|undefined):BrokerMode{
 if(environment==="preview")return "preview";
 if(environment==="production"&&release==="enabled")return "live";
 return "disabled";
}
