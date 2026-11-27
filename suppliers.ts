import {discountedPrice,type PriceFields,type Discount} from './pricing';
import { AppError } from '../auth';
import { database } from '../store';
import type { SupplierOffer } from './types';
export function validPrice(value:unknown,previous:number|null=null):number|null {
 if(value===undefined)return previous;
 if(value===null||value==='')return null;
 if(!Number.isSafeInteger(value)||(value as number)<0||(value as number)>100000000)throw new AppError('Le prix doit être positif, en centimes (1 000 000 € maximum).');
 return value as number;
}
export function validPricing(input:PriceFields,previous:PriceFields|null={}):PriceFields & {unitCostCents:number|null}{
 previous=previous||{};
 if(input.unitCostCents===undefined&&input.baseUnitCostCents===undefined&&input.discount===undefined)return {unitCostCents:validPrice(previous.unitCostCents),baseUnitCostCents:previous.baseUnitCostCents??null,discount:previous.discount??null};
 const discount=input.discount===undefined?(input.baseUnitCostCents!==undefined?previous.discount:null):input.discount;
 if(discount==null)return {unitCostCents:validPrice(input.unitCostCents,previous.unitCostCents??null),baseUnitCostCents:null,discount:null};
 if(typeof discount!=='object'||!['percent','amount'].includes(discount.type)||typeof discount.value!=='number'||!Number.isFinite(discount.value)||discount.value<0)throw new AppError('Remise invalide.');
 const base=validPrice(input.baseUnitCostCents===undefined?input.unitCostCents??previous.baseUnitCostCents??previous.unitCostCents:input.baseUnitCostCents);
 if(base===null)throw new AppError('Renseignez le prix unitaire avant de saisir une remise.');
 if(discount.type==='percent'&&(discount.value>100||Math.abs(discount.value*100-Math.round(discount.value*100))>0.000001)||discount.type==='amount'&&(!Number.isSafeInteger(discount.value)||discount.value>base))throw new AppError('La remise doit être comprise entre 0 et 100 %, ou entre 0 € et le prix unitaire, avec deux décimales maximum.');
 const clean:Discount={type:discount.type,value:discount.value};return {unitCostCents:discountedPrice(base,clean)!,baseUnitCostCents:base,discount:clean};
}
export function supplierOffers(part:{supplier?:string;reference?:string;suppliers?:SupplierOffer[];unitCostCents?:number|null;baseUnitCostCents?:number|null;discount?:Discount|null}):SupplierOffer[] {
 if(Array.isArray(part.suppliers))return part.suppliers;
 return part.supplier?[{id:'primary',name:part.supplier,reference:part.reference||'',unitCostCents:part.unitCostCents??null,baseUnitCostCents:part.baseUnitCostCents??null,discount:part.discount??null}]:[];
}
export function validateSuppliers(input:unknown):SupplierOffer[] {
 if(!Array.isArray(input)||input.length>100)throw new AppError('Cent fournisseurs maximum par pièce.');
 const seen=new Set<string>();return input.map(row=>{
  if(!row||typeof row.id!=='string'||!/^(primary|[a-f0-9-]{36})$/.test(row.id)||seen.has(row.id)||typeof row.name!=='string'||!row.name.trim()||row.name.length>200||typeof row.reference!=='string'||row.reference.length>200)throw new AppError('Fournisseur ou référence fournisseur invalide.');
  seen.add(row.id);return {id:row.id,name:row.name.trim(),reference:row.reference.trim(),...validPricing(row)};
 });
}
// Runs inside the receipt transaction. JSON-path updates preserve unrelated stock edits,
// and successive receipts of the same reference can update it without conflicting CAS writes.
export function receiptPricing(part:string,site:string,supplier:string,reference:string,unitCostCents:number|null,pricing:PriceFields={}) {
 const db=database(),ops=[],base=pricing.baseUnitCostCents??null,discount=pricing.discount??null;
 if(unitCostCents!==null)ops.push(db.prepare("UPDATE records SET data=json_set(data,'$.unitCostCents',?,'$.baseUnitCostCents',?,'$.discount',json(?)) WHERE id=? AND site=? AND kind='part'").bind(unitCostCents,base,JSON.stringify(discount),part,site));
 if(supplier){
  const offer={id:crypto.randomUUID(),name:supplier,reference,unitCostCents,baseUnitCostCents:base,discount};
  const offers=`COALESCE(json_extract(data,'$.suppliers'),CASE WHEN COALESCE(json_extract(data,'$.supplier'),'')<>'' THEN json_array(json_object('id','primary','name',json_extract(data,'$.supplier'),'reference',COALESCE(json_extract(data,'$.reference'),''),'unitCostCents',json_extract(data,'$.unitCostCents'),'baseUnitCostCents',json_extract(data,'$.baseUnitCostCents'),'discount',json_extract(data,'$.discount'))) ELSE '[]' END)`;
  ops.push(db.prepare(`UPDATE records SET data=json_set(data,'$.suppliers',json(CASE WHEN EXISTS(SELECT 1 FROM json_each(${offers}) WHERE json_extract(value,'$.name')=? AND json_extract(value,'$.reference')=?) THEN
   (SELECT json_group_array(json(CASE WHEN json_extract(value,'$.name')=? AND json_extract(value,'$.reference')=? AND ? IS NOT NULL THEN json_set(value,'$.unitCostCents',?,'$.baseUnitCostCents',?,'$.discount',json(?)) ELSE value END)) FROM json_each(${offers}))
   ELSE json_insert(${offers},'$[#]',json(?)) END)) WHERE id=? AND site=? AND kind='part'`).bind(supplier,reference,supplier,reference,unitCostCents,unitCostCents,base,JSON.stringify(discount),JSON.stringify(offer),part,site));
 }
 return ops;
}
