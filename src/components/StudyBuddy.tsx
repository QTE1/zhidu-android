/** Small animated avatar and access to the user's study preferences. */
export function StudyBuddy({onOpen, earned}:{onOpen:()=>void; earned:boolean}) {
  return <button type="button" className="buddy" aria-label="设置与存档" title="小芽 · 设置与存档" onClick={onOpen}>
    <svg aria-hidden="true" viewBox="0 0 48 48">
      <circle cx="24" cy="24" r="24" fill="#d8e9db"/>
      <path d="M2 36q19-18 44-3v15H2" fill="#8ac2a8"/>
      <g className="leaf">
        <path d="M24 21q0-10-8-11" stroke="#245b3f" strokeWidth="1.8" fill="none"/>
        <path d="M23 15Q21 7 11 8q1 9 12 7" fill="#4a9c65"/>
        <path d="M23 14Q23 4 35 5q-1 12-12 9" fill="#21734f"/>
      </g>
      <path d="M7 35C7 10 41 10 41 35L39 49H8" fill="#fff9e9"/>
      <g fill="#213d39" className="buddy-eyes">
        {earned?<path d="M14 32q3-5 6 0m8 0q3-5 6 0" stroke="#213d39" strokeWidth="1.7" strokeLinecap="round" fill="none"/>:<><ellipse cx="17" cy="30" rx="1.8" ry="2.4"/><ellipse cx="31" cy="30" rx="1.8" ry="2.4"/></>}
      </g>
      <path d="M22 33q2 3 4 0" fill="none" stroke="#213d39" strokeWidth="1.5" strokeLinecap="round"/>
      <path d="M12 34h3m18 0h3" stroke="#ffaa82" strokeWidth="2.8" strokeLinecap="round"/>
      <path d="M6 38l18 4 18-4-2 11H8" fill="#e4774d"/>
    </svg>
  </button>
}
