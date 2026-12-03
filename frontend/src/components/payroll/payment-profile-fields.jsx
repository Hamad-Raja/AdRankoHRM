import {FieldInput,FieldTextarea} from '@/components/ui/field-input';
import {ThemedSelect} from '@/components/ui/themed-select';
import {PayrollField} from './payroll-fields';
import {inputClass} from './payroll-format';
import {paymentRelationships,changePaymentProfile} from './payment-profile-form';
export default function PaymentProfileFields({value,onChange,errors={},disabled=false,bankOnly=false}){
 const change=(name,next)=>onChange(changePaymentProfile(value,name,next));
 const field=(name,label,max,extra={})=><PayrollField label={label} error={errors[name]}><FieldInput className={inputClass} maxLength={max} value={value[name]||''} onChange={e=>change(name,e.target.value)} autoComplete="off" {...extra}/></PayrollField>;
 return <fieldset disabled={disabled} className="grid min-w-0 gap-4 sm:grid-cols-2">
 {!bankOnly&&<PayrollField label="Preferred payment method" error={errors.preferredMethod}><ThemedSelect className={inputClass} value={value.preferredMethod||''} onChange={e=>change('preferredMethod',e.target.value)}><option value="">Not configured</option><option value="CASH">Cash</option><option value="BANK_TRANSFER">Bank transfer</option></ThemedSelect></PayrollField>}
 {(bankOnly||value.preferredMethod==='BANK_TRANSFER')&&<>{field('bankName','Bank name',120,{required:true})}{field('accountTitle','Account title',160,{required:true})}{field('accountNumber','Account number',64,{inputMode:'text'})}{field('iban','IBAN',80)}<PayrollField label="Account belongs to" error={errors.belongsTo}><ThemedSelect className={inputClass} required value={value.belongsTo||''} onChange={e=>change('belongsTo',e.target.value)}><option value="">Select relationship</option>{paymentRelationships.map(([key,label])=><option key={key} value={key}>{label}</option>)}</ThemedSelect></PayrollField>{value.belongsTo==='OTHER'&&field('relationshipDescription','Relationship description',160,{required:true})}<p className="text-xs text-muted-foreground sm:col-span-2">Enter the exact registered account title and an account number or IBAN. Format validation does not verify ownership or bank existence.</p></>}
 <div className="sm:col-span-2"><PayrollField label="Payment profile note (Optional)"><FieldTextarea className={`${inputClass} h-auto min-h-20 py-2`} maxLength={1000} value={value.note||''} onChange={e=>change('note',e.target.value)}/></PayrollField></div>
 </fieldset>;
}
