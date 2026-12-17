export type Priority = 'Most wanted' | 'Nice to have' | 'Surprise me';
export interface Wish { id:string; name:string; price:number; url:string; priority:Priority; image?:string }
export interface Participant { id:string; name:string; city:string; email:string; joined:boolean; wishes:Wish[]; giftStatus:'Not started'|'Shopping'|'Sent'; delivery?:string }
export interface Exchange { id:string; name:string; description:string; budget:number; currency:string; date:string; deadline:string; code:string; participants:Participant[]; restrictions:[string,string][]; assignments:Record<string,string>|null; role:'organiser'|'participant'; status:'active'|'completed' }
export interface ExchangeService { list():Promise<Exchange[]>; create(exchange:Exchange):Promise<Exchange>; draw(exchange:Exchange):Promise<Record<string,string>> }
export interface AuthService { signIn(email:string,password:string):Promise<void>; signUp(name:string,email:string,password:string):Promise<void>; signOut():Promise<void> }
