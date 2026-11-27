export const money = (cents:number|null|undefined) => cents==null?'Prix non renseigné':new Intl.NumberFormat('fr-FR',{style:'currency',currency:'EUR'}).format(cents/100);
export const priceInput = (cents:number|null|undefined) => cents==null?'':cents/100;
export const priceCents = (value:string) => value===''?null:Math.round(Number(value)*100);
export function stockValuation(parts:{id:string;unitCostCents?:number|null}[],quantity:(id:string)=>number) {
 let cents=0,missing=0;
 for(const part of parts){const count=quantity(part.id);if(count===0)continue;if(part.unitCostCents==null)missing++;else cents+=part.unitCostCents*count;}
 return {cents,missing};
}
export function orderTotal(order:{unitCostCents?:number|null;quantity?:number;lines?:{unitCostCents?:number|null;quantity?:number}[]}) {
 const lines=order.lines||[order];let cents=0,missing=0;
 for(const line of lines){if(line.unitCostCents==null||line.quantity==null)missing++;else cents+=line.unitCostCents*line.quantity;}
 return {cents,missing};
}

export type Discount={type:'percent'|'amount';value:number};
export type PriceFields={unitCostCents?:number|null;baseUnitCostCents?:number|null;discount?:Discount|null};
// The canonical unit cost is always net, so existing inventory/cost calculations stay consistent.
export function discountedPrice(base:number|null|undefined,discount?:Discount|null):number|null{
 if(base==null)return null;
 if(!discount)return base;
 return discount.type==='percent'?Math.round(base*(10000-Math.round(discount.value*100))/10000):base-discount.value;
}
export function priceFields(value:PriceFields):PriceFields{return {unitCostCents:value.unitCostCents??null,baseUnitCostCents:value.baseUnitCostCents??null,discount:value.discount??null};}
