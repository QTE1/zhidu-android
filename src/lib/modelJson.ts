/**
 * Parse the structured answer inside a model response. Some providers include
 * raw TeX in an otherwise valid JSON string. Repair only string content and
 * leave transport JSON, local data and cloud imports on strict JSON.parse.
 */
const ambiguousTex = /^(?:frac|forall|flat|fbox|frown|fcolorbox|footnotesize|fracslash|times|tan|tanh|theta|to|top|text|textrm|textbf|textsf|textit|texttt|textnormal|textstyle|textcolor|tag|tilde|triangle[a-zA-Z]*|tfrac|tiny|tbinom|tau|therefore|thinspace|thickspace|tensordot|tt|begin|beta|bar|binom|boxed|boldsymbol|big[a-zA-Z]*|backslash|breve|bullet|because|bot|bmod|bf|bm|bmatrix|brace[a-zA-Z]*|nabla|neq|ne|neg|ni|nu|nmid|not|notin|notni|notag|notparallel|nexists|nleq|ngeq|nsim|natural|normalsize|newline|newcommand|right[a-zA-Z]*|rightarrow|rangle|rbrace|rvert|rVert|rfloor|rceil|rho|rm|root|rule|raisebox|Re|real|rightharpoon[a-zA-Z]*)$/

export function parseModelJson<T=any>(raw:string):T {
  let quoted=false, out='', start=0
  for(let i=0;i<raw.length;i++){
    const c=raw[i]
    if(c==='"'){quoted=!quoted;continue}
    if(!quoted||c!=='\\')continue
    const next=raw[i+1]
    if(!next)break
    // Consume valid pairs atomically, including an escaped backslash preceding a formula.
    if(next==='\\'||next==='"'||next==='/'){i++;continue}
    if(next==='u' && /^[a-f0-9]{4}$/i.test(raw.slice(i+2,i+6))){i+=5;continue}
    const command=/^[A-Za-z]+/.exec(raw.slice(i+1))?.[0]||''
    if(ambiguousTex.test(command)||
       (!'bfnrt'.includes(next)&&(command.length>=2||/^[()[\]{},;:!%_$#&| ]$/.test(next)))){
      out+=raw.slice(start,i)+'\\\\'
      start=i+1
    }
    i++
  }
  return JSON.parse(out?out+raw.slice(start):raw)
}
