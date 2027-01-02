import{n as e}from"./rolldown-runtime-sJBDdmOt.js";import{D as t,E as n}from"./emotion-cVXcgnHS.js";import{n as r,t as i}from"./preview-BZkP7aMU.js";import{t as a}from"./react-BGJ90fIb.js";import{s as o}from"./chunk-2VFCK2OC-CbYPBViT.js";import{r as s,t as c}from"./button-DLjJxd3K.js";import{n as l,t as u}from"./createLucideIcon-D1mkzGBb.js";import{n as d,t as f}from"./chevron-up-wpG87tNB.js";import"./journal-DtdmQ10A.js";import{a as p,i as m,n as h,o as g,t as _}from"./journal-dates-pcP0G80g.js";import{t as v}from"./local-date-DCuSyhWj.js";var y,b;function x(){return(x=e((()=>{l(),y={name:`calendar-days`,size:24,node:[[`path`,{d:`M8 2v3`,key:`1ioesn`}],[`path`,{d:`M16 2v3`,key:`otl347`}],[`rect`,{x:`3`,y:`3`,width:`18`,height:`18`,rx:`2`,key:`h1oib`}],[`path`,{d:`M3 9h18`,key:`1pudct`}],[`path`,{d:`M8 13h.01`,key:`1sbv64`}],[`path`,{d:`M12 13h.01`,key:`y0uutt`}],[`path`,{d:`M16 13h.01`,key:`wip0gl`}],[`path`,{d:`M8 17h.01`,key:`p3bg7i`}],[`path`,{d:`M12 17h.01`,key:`p32p05`}],[`path`,{d:`M16 17h.01`,key:`ql8jdd`}]]},y.node,b=u(y)})))()}function S({gap:{days:e,from:t,to:n},today:r,open:i,onToggle:a,onPick:o,onShowMonth:s}){let l=e>T;return(0,w.jsxs)(`div`,{className:`journal-column journal-gap`,children:[(0,w.jsx)(c,{variant:`link`,size:`sm`,className:`h-9 w-full justify-start gap-3 px-0 font-normal text-muted-foreground after:h-px after:flex-1 after:bg-border hover:text-foreground hover:no-underline`,"aria-expanded":l?void 0:i,onClick:()=>l?s(n.slice(0,7)):a(),children:(0,w.jsxs)(`span`,{children:[(0,w.jsx)(`b`,{className:`font-medium`,children:_(t,n,r)}),` `,e===1?`nothing written`:`${e} days without writing`]})}),i&&(0,w.jsx)(`ul`,{children:Array.from({length:e},(e,t)=>{let r=v(n,-t),i=`${h(r).getDate()} ${g(r).slice(0,3)}`;return(0,w.jsx)(`li`,{children:(0,w.jsx)(c,{variant:`ghost`,size:`sm`,className:`h-8 border-border font-normal`,"aria-label":`${i}, ${m(r)}`,onClick:()=>o(r),children:i})},r)})})]})}function C({dates:e,today:t,onOpen:n}){return(0,w.jsxs)(c,{variant:`ghost`,size:`sm`,className:`journal-upcoming h-10 justify-start gap-2.5 border-border px-3 font-normal text-muted-foreground`,onClick:n,children:[(0,w.jsx)(b,{"aria-hidden":`true`,className:`size-4`}),(0,w.jsxs)(`span`,{children:[(0,w.jsx)(`b`,{className:`font-medium text-foreground`,children:`Upcoming`}),` `,e.map(e=>p(e,t)).join(` · `)]}),(0,w.jsx)(f,{"aria-hidden":`true`,className:`ml-auto size-4`})]})}var w,T;function E(){return(E=e((()=>{s(),x(),d(),w=o(),T=14})))()}var D,O,k,A,j,M,N,P,F,I,L;function R(){return(R=e((()=>{n(),D=a(),i(),E(),O=o(),t(),{expect:k,fn:A}=__STORYBOOK_MODULE_TEST__,j=`2026-12-24`,M=r.meta({args:{gap:{days:3,from:`2026-12-15`,key:`gap`,to:`2026-12-17`,type:`gap`},onPick:A(),onShowMonth:A(),onToggle:A(),open:!1,today:j},component:S,parameters:{docs:{description:{component:`Days without writing take one line in the journal. A short run opens into a button for each day. A long one opens the calendar instead.`}}},tags:[`ai-generated`]}),N=M.story({play:async({args:e,canvas:t,userEvent:n})=>{let r=t.getByRole(`button`,{name:`Dec 15 – 17 3 days without writing`});await k(r).toHaveAttribute(`aria-expanded`,`false`),await n.click(r),await k(r).toHaveAttribute(`aria-expanded`,`true`),await n.click(t.getByRole(`button`,{name:`16 Wed, December 2026`})),await k(e.onPick).toHaveBeenCalledWith(`2026-12-16`)},render:function(e){let[t,n]=(0,D.useState)(e.open);return(0,O.jsx)(S,{...e,open:t,onToggle:()=>n(!t)})}}),P=M.story({args:{gap:{days:34,from:`2027-01-09`,key:`gap`,to:`2027-02-11`,type:`gap`}},play:async({args:e,canvas:t,userEvent:n})=>{let r=t.getByRole(`button`,{name:`Jan 9, 2027 – Feb 11, 2027 34 days without writing`});await k(r).not.toHaveAttribute(`aria-expanded`),await n.click(r),await k(e.onShowMonth).toHaveBeenCalledWith(`2027-02`),await k(e.onToggle).not.toHaveBeenCalled()}}),F=A(),I=M.story({play:async({canvas:e,userEvent:t})=>{await t.click(e.getByRole(`button`,{name:`Upcoming Dec 31 · Jan 8, 2027`})),await k(F).toHaveBeenCalled()},render:()=>(0,O.jsx)(`div`,{className:`journal-column`,children:(0,O.jsx)(C,{dates:[`2026-12-31`,`2027-01-08`],onOpen:F,today:j})})}),L=[`ShortGap`,`LongGap`,`Upcoming`],N.input.parameters={...N.input.parameters,docs:{...N.input.parameters?.docs,source:{originalSource:`meta.story({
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
    // It opens where the gap ends, to look back from there.
    await expect(args.onShowMonth).toHaveBeenCalledWith("2027-02");
    await expect(args.onToggle).not.toHaveBeenCalled();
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