import{n as e}from"./rolldown-runtime-sJBDdmOt.js";import{D as t,E as n}from"./emotion-BaNIz2fb.js";import{n as r,t as i}from"./preview-CfH9FyMe.js";import{t as a}from"./react-BGJ90fIb.js";import{s as o}from"./chunk-242VQQM5-CCLELUHC.js";import{r as s,t as c}from"./button-BwGUOyGq.js";import{n as l,t as u}from"./createLucideIcon-Cp40_bsB.js";import{a as d,i as f,n as p,o as m,s as h,t as g}from"./journal-dates-BxLlQjSK.js";import"./journal-DAEX1hnc.js";var _,v;function y(){return(y=e((()=>{l(),_={name:`calendar-days`,size:24,node:[[`path`,{d:`M8 2v3`,key:`1ioesn`}],[`path`,{d:`M16 2v3`,key:`otl347`}],[`rect`,{x:`3`,y:`3`,width:`18`,height:`18`,rx:`2`,key:`h1oib`}],[`path`,{d:`M3 9h18`,key:`1pudct`}],[`path`,{d:`M8 13h.01`,key:`1sbv64`}],[`path`,{d:`M12 13h.01`,key:`y0uutt`}],[`path`,{d:`M16 13h.01`,key:`wip0gl`}],[`path`,{d:`M8 17h.01`,key:`p3bg7i`}],[`path`,{d:`M12 17h.01`,key:`p32p05`}],[`path`,{d:`M16 17h.01`,key:`ql8jdd`}]]},_.node,v=u(_)})))()}var b,x;function S(){return(S=e((()=>{l(),b={name:`chevron-up`,size:24,node:[[`path`,{d:`m18 15-6-6-6 6`,key:`153udz`}]]},b.node,x=u(b)})))()}function C({gap:{days:e,from:t,to:n},today:r,open:i,onToggle:a,onPick:o}){return(0,T.jsxs)(`div`,{className:`journal-column journal-gap`,children:[(0,T.jsx)(c,{variant:`link`,size:`sm`,className:`h-9 w-full justify-start gap-3 px-0 font-normal text-muted-foreground after:h-px after:flex-1 after:bg-border hover:text-foreground hover:no-underline`,"aria-expanded":e>14?void 0:i,onClick:a,children:(0,T.jsxs)(`span`,{children:[(0,T.jsx)(`b`,{className:`font-medium`,children:g(t,n,r)}),` `,e===1?`nothing written`:`${e} days without writing`]})}),i&&(0,T.jsx)(`ul`,{children:Array.from({length:e},(e,t)=>{let r=h(n,-t),i=`${p(r).getDate()} ${m(r).slice(0,3)}`;return(0,T.jsx)(`li`,{children:(0,T.jsx)(c,{variant:`ghost`,size:`sm`,className:`h-8 border-border font-normal`,"aria-label":`${i}, ${f(r)}`,onClick:()=>o(r),children:i})},r)})})]})}function w({dates:e,today:t,onOpen:n}){return(0,T.jsxs)(c,{variant:`ghost`,size:`sm`,className:`journal-upcoming h-10 justify-start gap-2.5 border-border px-3 font-normal text-muted-foreground`,onClick:n,children:[(0,T.jsx)(v,{"aria-hidden":`true`,className:`size-4`}),(0,T.jsxs)(`span`,{children:[(0,T.jsx)(`b`,{className:`font-medium text-foreground`,children:`Upcoming`}),` `,e.map(e=>d(e,t)).join(` · `)]}),(0,T.jsx)(x,{"aria-hidden":`true`,className:`ml-auto size-4`})]})}var T;function E(){return(E=e((()=>{s(),y(),S(),T=o()})))()}var D,O,k,A,j,M,N,P,F,I,L;function R(){return(R=e((()=>{n(),D=a(),i(),E(),O=o(),t(),{expect:k,fn:A}=__STORYBOOK_MODULE_TEST__,j=`2026-12-24`,M=r.meta({args:{gap:{days:3,from:`2026-12-15`,key:`gap`,to:`2026-12-17`,type:`gap`},onPick:A(),onToggle:A(),open:!1,today:j},component:C,parameters:{docs:{description:{component:`Days without writing take one line in the journal. A short run opens into a button for each day. A long one opens the calendar instead.`}}},tags:[`ai-generated`]}),N=M.story({play:async({args:e,canvas:t,userEvent:n})=>{let r=t.getByRole(`button`,{name:`Dec 15 – 17 3 days without writing`});await k(r).toHaveAttribute(`aria-expanded`,`false`),await n.click(r),await k(r).toHaveAttribute(`aria-expanded`,`true`),await n.click(t.getByRole(`button`,{name:`16 Wed, December 2026`})),await k(e.onPick).toHaveBeenCalledWith(`2026-12-16`)},render:function(e){let[t,n]=(0,D.useState)(e.open);return(0,O.jsx)(C,{...e,open:t,onToggle:()=>n(!t)})}}),P=M.story({args:{gap:{days:34,from:`2027-01-09`,key:`gap`,to:`2027-02-11`,type:`gap`}},play:async({args:e,canvas:t,userEvent:n})=>{let r=t.getByRole(`button`,{name:`Jan 9, 2027 – Feb 11, 2027 34 days without writing`});await k(r).not.toHaveAttribute(`aria-expanded`),await n.click(r),await k(e.onToggle).toHaveBeenCalledOnce()}}),F=A(),I=M.story({play:async({canvas:e,userEvent:t})=>{await t.click(e.getByRole(`button`,{name:`Upcoming Dec 31 · Jan 8, 2027`})),await k(F).toHaveBeenCalled()},render:()=>(0,O.jsx)(`div`,{className:`journal-column`,children:(0,O.jsx)(w,{dates:[`2026-12-31`,`2027-01-08`],onOpen:F,today:j})})}),L=[`ShortGap`,`LongGap`,`Upcoming`],N.input.parameters={...N.input.parameters,docs:{...N.input.parameters?.docs,source:{originalSource:`meta.story({
  play: async ({ args, canvas, userEvent }) => {
    const line = canvas.getByRole("button", {
      name: "Dec 15 – 17 3 days without writing",
    });
    await expect(line).toHaveAttribute("aria-expanded", "false");
    await userEvent.click(line);
    await expect(line).toHaveAttribute("aria-expanded", "true");
    await userEvent.click(
      canvas.getByRole("button", { name: "16 Wed, December 2026" }),
    );
    await expect(args.onPick).toHaveBeenCalledWith("2026-12-16");
  },
  render: function Render(args) {
    const [open, setOpen] = useState(args.open);
    return <JournalGap {...args} open={open} onToggle={() => setOpen(!open)} />;
  },
})`,...N.input.parameters?.docs?.source}}},P.input.parameters={...P.input.parameters,docs:{...P.input.parameters?.docs,source:{originalSource:`meta.story({
  args: {
    gap: {
      days: 34,
      from: "2027-01-09",
      key: "gap",
      to: "2027-02-11",
      type: "gap",
    },
  },
  play: async ({ args, canvas, userEvent }) => {
    const line = canvas.getByRole("button", {
      name: "Jan 9, 2027 – Feb 11, 2027 34 days without writing",
    });
    // It opens the calendar, so there is nothing here to expand.
    await expect(line).not.toHaveAttribute("aria-expanded");
    await userEvent.click(line);
    await expect(args.onToggle).toHaveBeenCalledOnce();
  },
})`,...P.input.parameters?.docs?.source}}},I.input.parameters={...I.input.parameters,docs:{...I.input.parameters?.docs,source:{originalSource:`meta.story({
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(
      canvas.getByRole("button", { name: "Upcoming Dec 31 · Jan 8, 2027" }),
    );
    await expect(onOpen).toHaveBeenCalled();
  },
  render: () => (
    <div className="journal-column">
      <JournalUpcoming
        dates={["2026-12-31", "2027-01-08"]}
        onOpen={onOpen}
        today={today}
      />
    </div>
  ),
})`,...I.input.parameters?.docs?.source}}}})))()}R();export{P as LongGap,N as ShortGap,I as Upcoming,L as __namedExportsOrder};