export const lessons = [
  {
    title: "Start with a number",
    problem:
      "Imagine a page with a +1 button and a number. Before you draw the button, work out what a single click should do.",
    edit: "Create engine.mjs in your new folder. Type the three statements, save the file, then run node engine.mjs in that folder. Repeat this command after each edit.",
    explain:
      "let gives the number a name. The second statement reads 4 on the right, adds 1 and saves 5 on the left. console.log prints the result.",
    experiment:
      "Run the file twice. Why do you see 5 again? Each run starts a new process and sets count to 4.",
    points: [
      {
        at: "let count = 4",
        tip: "Start a variable at 4. We use let because we plan to change it.",
      },
      {
        at: "count = count + 1",
        tip: "Read the right side first. Then replace the old value with the sum.",
      },
      {
        at: "console.log(count)",
        tip: "Print the current value so you can check your prediction.",
      },
    ],
  },
  {
    title: "Name the action",
    problem:
      "Later a click, a keyboard shortcut or a timer could all add one. How can they ask for the same thing?",
    edit: "Create an object called click. Give it an id field and put the addition behind an if that checks this field.",
    explain:
      "The object is a message. Its id names what happened. Our code only needs the word increment, so a browser can come later.",
    experiment:
      "Change only the id in click to reset. The condition fails and the output stays at 4.",
    points: [
      {
        at: "const click =",
        tip: "The braces group data. Here the object has just one field, id.",
      },
      {
        at: "if (click.id",
        tip: "The dot reads that field. Three equals signs compare it with a string.",
      },
      {
        at: "console.log(count)",
        tip: "This line runs even if the condition fails.",
      },
    ],
  },
  {
    title: "Describe the next change",
    problem:
      "If the rule changes count immediately, testing it also changes the running program. Can we inspect the decision first?",
    edit: "Move the rule into counter(message, count). Return an array with one object. Print that array as JSON, then print the original count.",
    explain:
      "An effect describes a job. plugin names the worker, type names the operation, and value carries the new number. The second line still says 4 because nobody has done the job yet.",
    experiment:
      "Call counter twice with the same arguments. Both results describe setting 5. This repeatable rule is the pure part of our framework.",
    points: [
      {
        at: "JSON.stringify(counter",
        tip: "Start at the call. JavaScript passes click and 4 into counter.",
      },
      {
        at: "if (message.id",
        tip: "Return early with an empty list if the message is unfamiliar.",
      },
      {
        at: "return [{ plugin",
        tip: "The square brackets let us return one job now and more later.",
      },
      {
        at: "console.log(count)",
        tip: "Only the returned object contains 5. The input is still 4.",
      },
    ],
  },
  {
    title: "Test the rule in isolation",
    problem:
      "You want a quick warning if a later edit breaks the counter. You can already write that check before building anything else.",
    edit: "Keep counter and click. Replace the print statements with two assertions. An assertion throws an error when a result differs from the value you expect.",
    explain:
      "The first check compares the complete effect. The second checks that an unknown message returns an empty array. Both paths use the same return type.",
    experiment:
      "Replace count + 1 with count + 2. Read the failed check in the terminal, then undo the change before continuing.",
    points: [
      {
        at: "const expected",
        tip: "Write the result you expect before checking the real one.",
      },
      {
        at: "if (JSON.stringify",
        tip: "For these fixed objects, comparing their JSON text checks every field in order.",
      },
      {
        at: "if (counter({",
        tip: "An empty array has length zero. This also catches an unexpected effect.",
      },
    ],
  },
  {
    title: "Give the number a home",
    problem:
      "An effect can ask for 5, but the next click needs somewhere to read that 5 from.",
    edit: "Keep counter. Replace the test code with a store object and the five lines that use it. getState reads the number. handle receives the first effect and writes its value.",
    explain:
      "The store is our first plugin. It owns a side effect, the assignment to count. The counter function still just returns data.",
    experiment:
      "Comment out store.handle(effects[0]). The program prints 4. This line is the exact place where a decision becomes a write.",
    points: [
      {
        at: "getState:",
        tip: "This short function reads count each time someone calls it.",
      },
      {
        at: "const effects = counter",
        tip: "Feed that number to the same decision you just tested.",
      },
      {
        at: "store.handle(effects",
        tip: "Arrays start at zero. Pass the first job to the store.",
      },
      {
        at: "count = effect.value",
        tip: "This assignment is the entire write operation.",
      },
    ],
  },
  {
    title: "Return two effects",
    problem:
      "Saving a number and displaying it are two separate jobs. Who decides whether both should happen?",
    edit: "Compute next once. Return one effect for store and another for screen. Add the screen plugin and pass it the second effect at index 1.",
    explain:
      "The terminal stands in for a screen. Both plugins receive 5 directly from the application. Neither needs a reference to the other.",
    experiment:
      "Remove only the call to screen.handle and print store.getState(). The number changes even when you skip drawing it.",
    points: [
      {
        at: "const next",
        tip: "Give the calculated result a name so both jobs use the same value.",
      },
      {
        at: "store.handle(effects",
        tip: "Save the first job’s value for the next click.",
      },
      {
        at: "screen.handle(effects",
        tip: "Give the second job to the plugin that prints the number.",
      },
    ],
  },
  {
    title: "Route effects by name",
    problem:
      "Handing effect zero to the store and effect one to the screen breaks as soon as the application returns a different list.",
    edit: "Put both plugins in an object. Replace the manual calls with dispatch. It reads state, asks the counter for effects and walks through them in order.",
    explain:
      'When effect.plugin is "screen", plugins[effect.plugin] means plugins.screen. The second dispatch reads the 5 written by the first, so the screen shows 6.',
    experiment:
      "Send a reset message between the two clicks. An empty array makes the loop run zero times, so the output stays the same.",
    points: [
      {
        at: "const plugins =",
        tip: "The short form creates two properties named store and screen.",
      },
      {
        at: "const effects = counter",
        tip: "Take a fresh snapshot once for this message.",
      },
      {
        at: "for (const effect",
        tip: "Each pass through the loop picks one job from the array.",
      },
      {
        at: "const plugin = plugins",
        tip: "The job chooses the destination by name, even if the order changes.",
      },
    ],
  },
  {
    title: "Extract a reusable engine",
    problem:
      "The dispatch function still mentions counter. A second application would have to edit our framework.",
    edit: "Move dispatch into a class. Its constructor remembers the application function and the plugins you give it. Pass the engine’s dispatch to handle so a plugin can send a message back.",
    explain:
      "new Engine creates one running instance. The arrow function keeps this pointing at that instance even when a plugin saves dispatch and calls it later.",
    experiment:
      "Pass a function that always returns [] as the first constructor argument. The engine runs both times and prints nothing.",
    points: [
      {
        at: "const engine = new Engine",
        tip: "Pass the counter function itself. The parentheses on Engine create an instance.",
      },
      {
        at: "this.app = app",
        tip: "Remember that function for later. The constructor does no counting.",
      },
      {
        at: "const effects = this.app",
        tip: "Now call the saved function with this message and this snapshot.",
      },
      {
        at: "plugin.handle(effect",
        tip: "Pass dispatch as a value. A plugin can decide when to call it.",
      },
    ],
  },
  {
    title: "Protect the plugin lookup",
    problem:
      "A spelling mistake in an effect gives us an error inside handle. How can we tell which plugin the application asked for?",
    edit: "Copy the plugin keys into an object with no prototype. Move one message into process. Check the key before calling handle.",
    explain:
      "The application assigns each key. The copy keeps the original plugin instances. Only the engine can change its own list of keys. A missing destination now produces an error with the key in it.",
    experiment:
      "Pass { store } and click once. Read the missing plugin error. Then pass { store, screen } again and change the effect destination to constructor. Why does that fail too?",
    points: [
      {
        at: "Object.assign(Object.create(null)",
        tip: "The new object has no prototype, so a built-in property cannot accidentally receive an effect.",
      },
      {
        at: "const state = this.plugins.store",
        tip: "Read state when processing this message. The store instance still belongs to the application.",
      },
      {
        at: "const plugin = this.plugins[effect.plugin]",
        tip: 'Read the key from the effect. For "screen", this picks the object at plugins.screen.',
      },
      {
        at: "if (!plugin) throw",
        tip: "Report the missing key before trying to call a method on undefined.",
      },
    ],
  },
  {
    title: "Reproduce an early reply",
    problem:
      "Make one click write 5 and then 6. Ask the store to reply after writing 5. When the application reads the number again, what will it see?",
    edit: "Keep Engine unchanged. Add onSuccess to the first write. Have store.handle call reply immediately and teach counter how to answer read.",
    explain:
      "The first handle calls dispatch before returning. That new call interrupts the loop, reads 5 and shows it. Only then can the original loop write 6. You just reproduced a timing bug with synchronous code.",
    experiment:
      "Move onSuccess to the second effect. The numbers agree for this one case. Next we will make the order predictable for any plugin.",
    points: [
      {
        at: 'onSuccess: "read"',
        tip: "The application chooses which message the first write should send back.",
      },
      {
        at: "if (effect.onSuccess)",
        tip: "The store sends read immediately, while handling the first write.",
      },
      {
        at: 'if (message.id === "read")',
        tip: "The engine calls the rule again. Right now count is only 5.",
      },
      {
        at: "value: count + 2",
        tip: "The original loop finally gets to its second write.",
      },
    ],
  },
  {
    title: "Queue the replies",
    problem:
      "The current message should finish all its effects before the application starts the next message.",
    edit: "Restore the first write’s onSuccess. Add queue and running to Engine. Replace dispatch so it always appends the message. Only the outermost call runs the loop.",
    explain:
      "The reply joins the end of the array. The loop reaches it after both writes. finally clears the queue and unlocks the engine even if a plugin throws.",
    experiment:
      "Put a log at the start of process. You should see increment followed by read. The previous step had the same messages in the same order, but the first one was still running when read began.",
    points: [
      {
        at: "this.queue.push",
        tip: "Every message gets a place at the back of the queue.",
      },
      {
        at: "if (this.running)",
        tip: "If a loop is already running, leave the reply for that loop.",
      },
      {
        at: "for (const item",
        tip: "The loop sees new entries appended while it processes the first one.",
      },
      {
        at: "this.queue.length = 0",
        tip: "Clear the used entries so the next click starts with an empty queue.",
      },
    ],
  },
  {
    title: "Start plugins in order",
    problem:
      "A plugin may send a message as soon as it starts. What happens if the screen is still setting itself up?",
    edit: "Return to the two-effect counter. Add a source plugin that dispatches during init. In start, hold the queue while calling each optional init, then dispatch ready to drain it.",
    explain:
      "The question mark in init?.() skips a missing method. The screen starts before it receives 5. The counter ignores ready, but that dispatch also processes the earlier increment.",
    experiment:
      "Remove the assignment of true inside start. The number now prints before the screen announces that it started. Restore the assignment.",
    points: [
      {
        at: "engine.start();",
        tip: "The host explicitly starts this version of the engine.",
      },
      {
        at: "start() {",
        tip: "Temporarily treat the engine as busy while plugins start.",
      },
      {
        at: 'dispatch({ id: "increment" });',
        tip: "The source queues its first message during initialization.",
      },
      {
        at: 'this.dispatch({ id: "ready" })',
        tip: "Start draining in arrival order, beginning with increment.",
      },
    ],
  },
  {
    title: "Simulate a slow request",
    problem:
      "Switch from the counter to two editor cards. Card 7 and card 8 each ask a loader for data. How can we test a delayed response without a server?",
    edit: "Keep the engine and make the store lookup optional. Replace counter with cards. The loader puts a function in pending for each request. Run those functions at the bottom of the file.",
    explain:
      "Each function remembers its own card and reply. This is a closure. Calling it later sends loaded back through the same message loop.",
    experiment:
      "Reverse pending before the loop. You should see 8 first. You can now reproduce a slow network in a repeatable test.",
    points: [
      {
        at: 'if (message.id === "open")',
        tip: "Opening a card asks for a read. No response exists yet.",
      },
      {
        at: "pending.push",
        tip: "Save a function in the array. The arrow keeps its body from running now.",
      },
      {
        at: "for (const finish",
        tip: "Call each saved function to deliver a result on demand.",
      },
      {
        at: 'if (message.id === "loaded")',
        tip: "A new message lets the application decide what to show.",
      },
    ],
  },
  {
    title: "Uninstall one plugin",
    problem:
      "Leave the editor and reopen it before the replies arrive. A new loader has the same name. Why should it accept work from the previous visit?",
    edit: 'Install a fresh loader with engine.use. The loader creates an AbortController and checks its signal before dispatching.',
    explain:
      "remove calls dispose. The loader aborts its controller, so the first two callbacks skip dispatch. Only card 9 appears.",
    experiment:
      "Call the first remove again after reinstalling. The removed flag protects the new loader.",
    points: [
      {
        at: "const controller = new",
        tip: "Each installation owns a switch. Calling abort flips it permanently.",
      },
      {
        at: "const signal = controller.signal",
        tip: "Each callback keeps the signal from its loader.",
      },
      {
        at: "      controller.abort();",
        tip: "The loader cancels its own pending requests.",
      },
      {
        at: "if (signal.aborted) return;",
        tip: "Skip dispatch if the loader has been removed.",
      },
    ],
  },
  {
    title: "Close just one card",
    problem:
      "Closing card 7 should leave the loader available for card 8. We need to track the lifetime of a single owner as well as the plugin.",
    edit: "Add a scope name to the read effect. Keep a controller for each name. Combine the card and plugin signals with AbortSignal.any. Replace the reinstall code with releaseScope for card 7.",
    explain:
      "Either signal can stop a reply. This example discards the result. To actually stop an HTTP transfer a plugin must also pass the signal to fetch.",
    experiment:
      "Change cards.7 to cards.8 in releaseScope. The screen should now show only 7.",
    points: [
      {
        at: 'scope: "cards."',
        tip: "Name the owner using the card number. Two cards can use the same plugin.",
      },
      {
        at: "this.scopes.set",
        tip: "Allocate one controller per active name and reuse it for later jobs.",
      },
      {
        at: "const signal = AbortSignal.any",
        tip: "A combined signal is cancelled as soon as either of its inputs is cancelled.",
      },
      {
        at: "engine.releaseScope",
        tip: "End card 7’s work. Card 8 still has its own live controller.",
      },
    ],
  },
  {
    title: "Reopen the same card",
    problem:
      "An old read for card 7 is still pending when the user opens a new card with the same name. Should both replies appear?",
    edit: "After releasing cards.7, dispatch open for 7 again. Deliver all three replies in order. Then remove the loader.",
    explain:
      "The first callback holds the old aborted signal. The second still owns card 8. The third uses a fresh signal for 7. You have built a small framework that runs two applications with the same message loop.",
    experiment:
      "Move remove() above the reply loop. The loader’s replies will be ignored.",
    points: [
      {
        at: "engine.releaseScope",
        tip: "The first request still holds a reference to the old signal.",
      },
      {
        at: "this.scopes.delete",
        tip: "Forget the old controller so the next open can create a fresh one.",
      },
      {
        at: "for (const finish",
        tip: "Deliver all three results. Only the second and third reach the application.",
      },
      {
        at: "remove();",
        tip: "Remove the loader registration.",
      },
    ],
  },
];
