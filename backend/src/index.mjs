import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient,GetCommand,PutCommand,ScanCommand } from '@aws-sdk/lib-dynamodb';
import {makeHandler} from './api.mjs';
const db=DynamoDBDocumentClient.from(new DynamoDBClient({}));
const TableName=process.env.TABLE_NAME;
const store={
 async get(id){return (await db.send(new GetCommand({TableName,Key:{id},ConsistentRead:true}))).Item;},
 async list(userId){
   const events=[];let key;
   // MVP: paginated scan; replace with a membership index for larger deployments.
   do {const page=await db.send(new ScanCommand({TableName,ExclusiveStartKey:key}));events.push(...(page.Items||[]).filter(e=>e.organiserId===userId||e.participants.some(p=>p.joined&&p.id===userId)));key=page.LastEvaluatedKey;}while(key);
   return events;
 },
 async create(e){await db.send(new PutCommand({TableName,Item:e,ConditionExpression:'attribute_not_exists(id)'}));},
 async save(e,expected){await db.send(new PutCommand({TableName,Item:e,ConditionExpression:'#v = :v',ExpressionAttributeNames:{'#v':'version'},ExpressionAttributeValues:{':v':expected}}));}
};
export const handler=makeHandler(store);
