import {calendarDate,pkr,preparationMonth,readable} from './payroll-format';

export default function SalarySlipPrint({record,own=false}){
 const payment=record.payment;
 const status=record.status==='PAID'&&!payment?'Payment not recorded':readable(record.status);
 const earnings=[{label:'Prorated basic salary',amount:record.earnedBasic},...record.earnings];
 const count=Math.max(earnings.length,record.deductions.length,1);
 const itemLabel=item=>item.label||readable(item.type);
 return <article className="salary-print" aria-label="Printable salary slip">
 <header className="salary-print-header"><img src="/adranko-logo-print.svg" alt="ADRANKO"/><div><h1>Salary Slip</h1><p>{preparationMonth(record.month)}</p><span className="salary-print-status">{status}</span></div></header>
 <dl className="salary-print-employee">{[['Employee',record.employeeName],['Employee ID',record.employeeCode],['Department',record.organization?.department||'Not recorded'],['Designation',record.organization?.designation||'Not recorded'],['Pay period',calendarDate(record.period.dateFrom)+' to '+calendarDate(record.period.dateTo)]].map(([label,value])=><div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
 <dl className="salary-print-summary">{[['Monthly basic',pkr(record.monthlyBasic)],['Payable days',record.totalPayableDays],['Worked days',record.workedDays]].map(([label,value])=><div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
 <table className="salary-print-items"><colgroup><col/><col className="salary-print-amount-col"/><col/><col className="salary-print-amount-col"/></colgroup><thead><tr><th colSpan="2" className="salary-print-section">Earnings</th><th colSpan="2" className="salary-print-section">Deductions</th></tr><tr><th>Description</th><th>Amount (PKR)</th><th>Description</th><th>Amount (PKR)</th></tr></thead><tbody>{Array.from({length:count},(_,index)=>{const e=earnings[index],d=record.deductions[index];return <tr key={index}><td>{e&&itemLabel(e)}</td><td>{e&&pkr(e.amount)}</td><td>{d?itemLabel(d):index===0?'No deductions':null}</td><td>{d?pkr(d.amount):index===0?'—':null}</td></tr>;})}<tr className="salary-print-totals"><th>Total earnings</th><td>{pkr(record.grossPay)}</td><th>Total deductions</th><td>{pkr(record.totalDeductions)}</td></tr></tbody></table>
 <dl className="salary-print-gross"><div><dt>Gross pay</dt><dd>{pkr(record.grossPay)}</dd></div><div><dt>Unearned basic <small>(reference only)</small></dt><dd>{pkr(record.unearnedBasic)}</dd></div></dl>
 <dl className="salary-print-net"><dt>Net payable</dt><dd>{pkr(record.netPay)}</dd></dl>
 {payment&&<section className="salary-print-payment"><h2>Payment details</h2><dl>{[['Method',payment.method?readable(payment.method):'Not recorded'],['Payment date',payment.paidOn?calendarDate(payment.paidOn):'Not recorded'],['Amount paid',payment.amount!=null?pkr(payment.amount):'Not recorded'],...(!own&&payment.reference?[['Transaction ID',payment.reference]]:[])].map(([label,value])=><div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl></section>}
 <footer>System-generated salary slip</footer>
 </article>;
}
