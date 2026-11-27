'use client';
import {PriceFields} from '../shared/price-fields';
import type { SupplierOffer } from '../../lib/maintenance/types';
import { money,priceFields } from '../../lib/maintenance/pricing';
export function SupplierFields({draft,onChange}:{draft:any;onChange:(patch:any)=>void}) {
 const offers:SupplierOffer[]=draft.suppliers??(draft.supplier?[{id:'primary',name:draft.supplier,reference:draft.reference||'',unitCostCents:draft.unitCostCents??null,baseUnitCostCents:draft.baseUnitCostCents??null,discount:draft.discount??null}]:[]);
 const change=(id:string,patch:Partial<SupplierOffer>)=>onChange({suppliers:offers.map(o=>o.id===id?{...o,...patch}:o)});
 return <>
 <PriceFields value={draft} onChange={onChange} label="Prix unitaire de référence (€ HT, facultatif)"/><small>Le prix net chiffre les prochaines pièces consommées. Les rapports déjà enregistrés conservent leur prix.</small>
 <details className="supplier-offers" open={offers.length>1||undefined}><summary>Fournisseurs de cette pièce ({offers.length})</summary><p className="muted">Même pièce et même stock ; chaque fournisseur peut avoir sa référence et son prix.</p>
 {offers.map(offer=><fieldset key={offer.id}><legend>Fournisseur</legend><label>Nom *<input required maxLength={200} value={offer.name} onChange={e=>change(offer.id,{name:e.target.value})}/></label><label>Référence chez ce fournisseur<input maxLength={200} value={offer.reference} onChange={e=>change(offer.id,{reference:e.target.value})}/></label><PriceFields value={offer} onChange={patch=>change(offer.id,patch)} label="Prix unitaire (€ HT)"/>{offer.unitCostCents!=null&&<button type="button" onClick={()=>onChange(priceFields(offer))}>Utiliser ce prix comme référence</button>}<button type="button" onClick={()=>onChange({suppliers:offers.filter(o=>o.id!==offer.id)})}>Retirer ce fournisseur</button></fieldset>)}
 <button type="button" onClick={()=>onChange({suppliers:[...offers,{id:crypto.randomUUID(),name:'',reference:'',unitCostCents:null}]})}>Ajouter un fournisseur</button></details></>;
}
export function SupplierChoice({part,onSelect}:{part:any;onSelect:(offer:SupplierOffer)=>void}) {
 const offers:SupplierOffer[]=part?.suppliers??(part?.supplier?[{id:'primary',name:part.supplier,reference:part.reference||'',unitCostCents:part.unitCostCents??null,baseUnitCostCents:part.baseUnitCostCents??null,discount:part.discount??null}]:[]);
 if(!offers.length)return null;
 return <label>Fournisseur enregistré (facultatif)<select defaultValue="" onChange={e=>{const offer=offers.find(o=>o.id===e.target.value);if(offer)onSelect(offer);}}><option value="">Choisir ou saisir librement ci-dessous…</option>{offers.map(o=><option key={o.id} value={o.id}>{o.name} · {o.reference||'Sans référence fournisseur'} · {money(o.unitCostCents)}</option>)}</select></label>;
}
