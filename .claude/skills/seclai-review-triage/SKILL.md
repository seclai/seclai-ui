---
name: seclai-review-triage
description: Triage PR review comments and cold-review findings in a Seclai repo by evidence class and by whether they touch published surface, into fix / ask / nothing / push back, and run the cold-review gate in rules.md before reporting. Use when addressing review comments or unresolved PR threads, when a /code-review result is pasted in, before replying to or resolving threads, before reporting a change or a review round, and when review rounds keep finding new problems.
---

# Triaging review comments

> **Don't edit a vendored copy.** This file is maintained in one Seclai
> repository and copied into other Seclai repos with `git subtree`, so an edit to a copy
> is overwritten on the next sync. Everything it asks for can be done from the
> checkout it is copied into.

**Read `rules.md` next to this file.** Its cold-review gate runs on your response
diff before you reply (§6).

**Fetch the PR's own threads first.** A pasted `/code-review` result is a second
input, not a substitute:

```
gh api graphql -f query='{ repository(owner:"seclai",name:"<repo>") {
  pullRequest(number:<n>) { reviewThreads(first:100) { nodes {
    id isResolved comments(first:1){ nodes { path line databaseId body } } } } } }'
```

**State what the PR is for before reading a finding**, a sentence each: its goal,
the design it chose, and what it ruled out. Weigh every finding against that. A
finding that re-opens a decision already made in this PR or an earlier round is
answered by citing the decision, not by changing the code back.

## 1. Classify each finding

| Class | Test | Disposition |
|---|---|---|
| **Proven** | You can write a failing test today from input that occurs | Fix (§4, §5) |
| **Contract** | A published statement is false: README, CHANGELOG, docstring, SKILL.md, a comment | Make it true once, by the smallest change: narrow the claim or delete it. A qualifier ("unless…", "except…") adds a claim, so it is not the smallest change |
| **Latent** | Provably wrong when reached; you can name the absent condition | **Nothing**, unless it would ship a break or a wrong request to consumers |
| **Speculative** | Hypothesised from code shape | Nothing |
| **Opinion** | Naming, reuse, dedupe, where a rule lives, a narrower type | Internals: **nothing**. New public surface: **ask** (§2) |
| **Consequence** | A true statement about an effect elsewhere | Record it in the reply |

The class is yours to assign; a label arriving with the finding is an input.

**Check that the finding is right before acting.** Name the command whose output
would prove your answer wrong, and run it: build the consumer, run the test, read
the code that settles it. Confident it is wrong: push back and change nothing.
Unsure: say which part you doubt, then act. Right diagnosis with a wrong suggested
fix: take the diagnosis, replace the repair, say both.

## 2. What it touches decides the process

| It touches | Then |
|---|---|
| **Published surface**: a public name or signature, what goes on the wire, what a response deserializes into, a default or version constant, an exported type, a log line or other string the docs list, a CHANGELOG heading or **Breaking:** label | **Decide, don't patch.** Compare with the last tag; ask the user when the fix trades one consumer outcome for another |
| **Internal code** in this PR | Fix if proven or contract; otherwise nothing |
| **Trivial**: an internal comment, a test name, helper dedupe, a log line the docs don't list | One pass (delete, or the smallest true change) or nothing. Never a second pass |

**Unreleased public surface can still change freely; released surface cannot.**
An opinion on a public name added in this PR is a decision to make now, with the
user, because a rename after release is breaking. The same opinion on a released
name is a major-version question.

## 3. Measure the round before fixing it

Signals that the rounds are churning instead of converging. Count only findings
that change implementation, or prose already corrected once: a first correction
to prose is not churn.

- the finding count stays flat or rises across three rounds;
- a fix needed another fix, and both changed behaviour;
- the response diff approaches the size of the change under review, counting
  implementation lines, not reworded prose;
- more than half the findings land on the previous round's fixes, on a full-diff
  review. A delta review lands there by construction, so there ask instead
  whether the round returns as many findings as the round that produced the code
  it reviews, twice in a row;
- the same sentence is found false in two rounds, or two rounds pull it in
  opposite directions. Delete it rather than reword it, unless it is the one
  place a decision of this PR is recorded; then cut it to that decision.

**Two firing: stop fixing finding by finding; the review does not stop.** Churn
means a requirement or the design is unclear. The ways out are to make it clear
and to split out the adjacent or larger work, often both. Say which signal fired,
name the requirement nobody stated or the design that does not hold, propose the
way out, and let the user decide. Never stop, skip or freeze review because
rounds keep finding things.

**A fix that needed a fix, where both changed behaviour, is enough on its own:** the design is usually the
defect. Write a design note before any further fix or split: the invariant; the sites that
make the same decision, found by name and by the shape of the mistake, and how
many there are; and two or three genuinely different designs (one owner, a
different data shape, deleting the mechanism), each with pros, cons and size, and
the one recommended. Before the user chooses, give each design to its own cold
subagent with the note minus the recommendation, and ask it to break that design:
the input where it gives the wrong result, and its real size.
Doing the chosen design in this PR is a legitimate outcome when it is small or
central to the PR.

**Once a round has no finding that changes behaviour, your edits are the next
round's input.** From then on a finding in §2's Trivial row gets nothing or a
deletion, never a rewording. Such a round is the stop condition (§7).

After the first round, review only the delta since the last reviewed commit, not
`HEAD~1..HEAD` counted by hand.

## 4. Scope of a fix

**Delete, or add a guard. Do not add a named concept** (a new function, type,
option, or config key) to the code under review to answer a finding. Each new name is
surface for the next round. If a fix seems to need one, stop and say so.

**Do not widen scope to make a test easy.** Supporting a shape nothing uses, because
a test needed it, is new work with its own review rounds.

**A fix that adds or changes a mechanism is a new change, not a repair**: a new
option, timeout, fallback, retry, client or error type. Do not write it in answer to
a finding. Write down what it must do for each case (each way a stream or poll ends,
and its outcome), agree it with the user, then implement it, in its own PR unless
the user puts it in this one.

## 5. Verifying a fix

**A test added for a finding must fail without the fix.** Undo the fix, watch the
test fail, restore it. Say that you did. That proves the fix does what it says, not
that it is right; when the cold-review gate runs, its Break prompt checks the second.

## 6. Replies and threads

- One reply per thread, posted after the repo's checks and the cold-review gate on
  the response diff (`rules.md`) pass. The user commits and pushes, so say the change is in
  the working tree.
- **Resolve only after the user reports the push** and
  `gh pr view --json headRefOid` shows the new head, and only threads you changed.
  A pushback, a doubt, or a question for the user stays open unless the user says to
  resolve it.
- **Lead with the disagreement** when there is one. Dispute the claim, not the
  reviewer.
- A review written against unpushed commits has no threads. Reply with one PR
  comment once the commits are pushed.

## 7. Reporting the round

Lead with the class counts and how many findings changed behaviour. For example:
"9 findings: 2 proven, 4 latent, 1 contract, 2 opinion; 2 changed behaviour". When
none changed behaviour, say so in the first line: that is the stop condition. Then
list the pushbacks and doubts before the fixes. Report the classes you assigned,
not the ones the review claimed. Say what the cold-review gate found on the
response diff. End with:

```
Findings that change behaviour: N
Pushed back / asked: N
Below the bar: N — said on the thread
Fixes verified by undoing them: N of N
Cold-review gate on the response diff: N findings, N changed behaviour | skipped (<10 lines)
```
