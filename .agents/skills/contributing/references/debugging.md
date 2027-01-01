# Repair a bug

1. **See it happen.** Use the running app and do what the report says. If you can't
   see it, say so, and don't repair a guess.
2. **Write down what should happen and what does,** in the words of the person who
   uses it.
3. **Find the first moment where it goes wrong.** Follow the value or the event
   through the code, with temporary logs if needed. Remove them afterwards.
4. **Ask who owns this fact.** Many of our bugs had two owners: the app and the list
   both chose the marked row, two places both kept the text. Remove one owner.
   Keeping both in step is a workaround.
5. **Is the cause in a library?** Then read [libraries.md](libraries.md) before you
   write anything.
6. **Write the test that fails,** at the level that [write-tests.md](write-tests.md)
   names. Then repair it.
7. **Look for the same fault next to it:** the other browser, a phone, a page opened
   by its address, somebody else writing at the same time.

## Signs that you are on the wrong way

- The repair needs a time, such as "wait 50 ms".
- It is the second or third repair of the same file.
- It adds a flag that says whether something else is done.
- You explain it with "probably".

Stop at any of them, and go back to step 3.

## Measure before you claim

Don't give a number, a cause or "this is faster" from memory. Measure it, for about
a minute, before and after. Say "I didn't measure this" if you didn't.
