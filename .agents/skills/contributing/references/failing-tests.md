# A test or CI failed

**A test that failed once is a bug with an unknown cause.** Don't start it again.
In most of our cases, the app had the fault and not the test.

If main is red, or the merge queue fails for a reason that is already on main, that
comes before everything else. Nothing merges until it is repaired.

## Find the cause

1. **Save the recording** before it expires:

   ```sh
   gh run view <run> --log-failed > /tmp/failed.log
   gh run download <run> --dir /tmp/failed
   mise exec -- pnpm --filter @acme/web exec playwright show-trace <trace.zip>
   ```

2. **Look at the picture first,** then at the steps, then at the log. Explaining a
   failure from its log alone has led us to the wrong cause more than once.
3. **Write down what happened in which order.** Most failures are two events whose
   order is open: an answer and a click, a focus and a key, a save and a closed tab.
4. **Force that order.** Hold back the answer, or delay the one script, until the
   test fails every time. If it doesn't fail, you don't have the cause yet.
   Passing many times in a row proves little: one test passed 270 times and failed
   only if a file came 78 to 91 ms after a tap.
5. **Repair it where a person would meet it.** Change the test only if the app was
   right.
6. **Show both:** the old version fails on demand, and the new one passes.

## The same change, elsewhere

If your repair changes how something behaves, search for every test that does the
same thing, such as closing a tab. They may have relied on the old behavior.

## On a shared computer

Some failures come from the computer, not from the code:

- Chromium drops its requests when a Docker container or network starts or stops
  (`ERR_NETWORK_CHANGED`). Stories then fail with `Failed to import test file` or
  `did not become ready within 60000ms`. Compare the time with
  `journalctl -k | grep veth`.
- A test that is too slow under load isn't proven slow. Use the number of workers
  that our scripts set.
- Stop a process by its number, never by its name. Others work here too.

Name it as the cause only if you saw it, not because nothing else came to mind.
