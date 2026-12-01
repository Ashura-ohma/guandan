# Original Guandan engine

`engine.js` is an original, dependency-free ES module. The base rules engine and AI are original. The public counting and greedy hand-plan functions adapt MIT-licensed upstream modules; see UPSTREAM.md.

## API

```js
import { createGame, chooseMove, play, pass, nextRound } from './engine.js';
const state = createGame({ level: 2, difficulty: 'normal', seed: 'optional' });
const move = chooseMove(state, state.turn);
if (move) play(state, state.turn, move.ids, move.combo);
else pass(state, state.turn);
if (state.result) {
  const next = nextRound(state);
}
```

- Cards: `{id, rank, suit, pack}`. Ranks 2–14 are 2–A; 15/16 are small/big
  jokers. Suits are S/H/C/D/J. Every physical card has a unique id.
- Teams are 0+2 and 1+3. Play advances 0→1→2→3, skipping finished hands.
- `createGame({level, difficulty, seed, dealer, teamLevels})` deals 27 cards each.
  Defaults: level 2, normal difficulty, first seat 0, both team levels equal to
  the selected level. A seed yields a repeatable deal.
- `play(state, seat, ids, optionalDeclaration)` and `pass(state, seat)` mutate
  and return state. Invalid actions throw before modifying it.
- `classify(cards, level, optionalTarget)` returns a combination or null.
  With a target it chooses the cheapest winning declaration; without one it
  chooses the strongest. `classifyAll` returns all possible declarations.
- `canBeat(combo, target)` checks a strict overcall. Passing is not a move.
- `getLegalMoves(state, seat)` returns `{ids, cards, combo}[]` for the current
  seat. It covers all playable combination types/strengths and wildcard
  allocations, with representative physical-card arrangements rather than
  exponentially enumerating equivalent copies. Players may submit any legal
  card selection, including ones outside the hint list.
- `chooseMove(state, seat)` returns a legal move or null to pass. It only uses
  its own cards and other players' public hand sizes; it does not inspect
  opponents' or its partner's cards. It is a heuristic AI, not a trained model.
- Helpers: `sortHand`, `cardLabel`, `rankLabel`, `comboLabel`, `isWild`,
  `rankStrength`, `createDeck`, `shuffle`, `seededRandom`.
- Combination fields: `type`, `rank`, `key`, `size`, `bomb`, `bombTier`, `label`,
  `wildAssignments`, `wildUsed`; some also have `sequence`, `suit`, `pairRank`.
- Core state: `hands`, `turn`, `trick`, `finished`, `result`, `level`,
  `teamLevels`, `difficulty`, `passes`, `history`, `lastAction`, `lastTrick`.
  The full state is JSON-serializable for offline resume.
- `result` reports `winnerTeam`, `order`, `upgrade`, `nextLevel`, `teamLevels`,
  `matchWon`, `doubleDown`, `tiedLast`. In a double-down, the opponents' exact
  individual order is unresolved; `tiedLast` explicitly identifies them.
- `lastAction` includes `type`, `seat`, `cards`, and where applicable `combo`,
  `finish`, `place`, `trickClosed`, `partnerLead`, and `nextSeat`.

## Casual rules profile

Two decks, 108 cards. Hearts of the current level are wild in combinations,
but cannot impersonate a joker; when played singly they remain level cards.
Ordinary plays are singles, pairs, triples, full houses, five-card straights,
three consecutive pairs, and two consecutive triples. Ace can be low or high
in a run, without wrap-around. Level cards occupy their natural rank in runs.

Bomb order is four-card bomb < five-card bomb < straight flush < six-or-more
bomb < four jokers. Larger equal-size bombs compare rank. Wildcards allow
nine- and ten-card bombs. Four jokers always win.

Other active players passing ends the trick; if its winner has finished,
their partner gets the free lead (接风). A prior pass does not prevent a later
overcall. First+second/third/fourth gives that team +3/+2/+1 levels. A must be
played; at A, first+second or first+third completes the match. There is no
tribute/return-tribute exchange or repeated-A penalty in this quick casual
edition. This profile is not advertised as a complete tournament ruleset.

Rules were cross-checked against these primary institutional publications:

- Southeast University: [two-deck rules PDF](https://xxgk.seu.edu.cn/_upload/article/files/44/c8/f455e1d04d2a998e40454931740a/4f853bb4-29b9-45dc-9c56-7627ed4c9726.pdf)
- Nanjing Sport Institute: [event and rules](https://www.nsi.edu.cn/ntzqxy/b3/a0/c3045a45984/page.htm)

## Verification

Run `node --test tests/engine.test.js` in this directory. Tests cover each
pattern, bomb ordering, edge runs, wildcard ambiguity, forbidden joker
substitution, an independent exhaustive wildcard oracle, brute-force move
coverage, invalid-command atomicity, passing/接风, upgrades, A clearing,
AI hidden-hand independence, and 250 complete reproducible games with
card-conservation and termination assertions.

## Public trick display (1.1.0)

`getTrickTimeline(state)` reconstructs completed and ongoing tricks from public history; `getCurrentTrick(state)` returns four-seat last plays, last actions, and current winner. Passes do not erase a seat’s last play. A closed trick clears the current table immediately while remaining replayable. These helpers do not mutate saved state and accept version-1 histories, including missing closure markers. See `tests/tricks.test.js` for an independent incremental oracle over full games.

- `publicCardCount(state, seat)`: aggregate unseen rank counts based only on own hand and public play history.
- `suggestHandPlan(hand, level)`: a non-optimal greedy legal partition of own cards; no hidden information.

## Bounded endgame coaching and paired AI evaluation

`coachAdvice` can certify **两手收尾** for 2–10 cards: the first play is legal now, nobody (including partner) can overcall it, and every remaining card forms a single legal free lead. A proof uses only the acting hand, public sizes and public plays. It will decline many true lines rather than assume that a bomb is absent. Flat rank counts do not identify which seat holds a card. Guards for partner control and immediate finish take precedence. `chooseMove` strategy is unchanged; this is an optional coaching explanation, not a stronger-difficulty claim. Hidden-hand permutations, impossible counters, positive replay and abstention are regression tested.

`benchmarks/paired-ai.mjs` compares on identical deals with teams swapped, rotating dealer and level. The unshipped general two-play policy in `benchmarks/experiments/` scored 107–93 on 100 exploratory pairs. On an independent, frozen 750-pair holdout: **760–740**, 33 both won, 694 split, 23 both lost; net upgrade points **−12**. No decision to replace the production policy. Against the actual shipping policy with the experimental switch off, 100/100 pairs split, 100–100 games and net upgrade 0. For reproducing with the original snapshot, save the baseline as an ES module and run:

```sh
git show 37a625a8a899eb951ac94d8447fba27be550e767:engine.js > /tmp/guandan-baseline.mjs
node benchmarks/paired-ai.mjs /tmp/guandan-baseline.mjs 0 750 holdout-v1 benchmarks/experiments/two-play-candidate.mjs
node benchmarks/movegen.mjs /tmp/guandan-baseline.mjs 120 9
```

The coach reuses its already-enumerated legal candidates instead of asking the bot to enumerate them again. On 240 fixed early/middle-of-trick positions (120 seeded openings plus the first response), median of 9 alternating Node runs: 430.5 → 245.8 ms **for the entire batch** (−42.9%). Independent legal generation 163.4 → 162.0 ms, no material speed claim. Candidate lists (including physical IDs, order and wildcard maps) and early advice were deep-equal on all 240. These are local CPU measurements, not mobile frame times or a universal speed guarantee.

## Optional club-profile tribute (`club-v1`)

Classic mode may opt in to exchanges **between** deals. Fresh matches and old saves with no last standings start without tribute. Default classic, quick, and practice rules are unchanged. This is a named offline house profile of the exchange rules, not tournament certification: A-failure demotion is governed separately by the optional A challenge below; clocks and referee decisions remain out of scope.

Source: [China University of Petroleum, event rules, §§4–5](https://www.cup.edu.cn/jiguan/docs/2024-03/a37a68b7f82c405f94a214c2becf7cc3.pdf). [Nanjing Sport Institute event rules](https://www.nsi.edu.cn/jgzj/09/70/c1954a67952/page.htm) illustrates that equal double-tribute direction differs across event profiles; do not silently combine those variants. Independently implemented; the MIT `itsVicOC/guandan` tribute module was read as a cross-check, not copied. This profile fixes the following choices explicitly:

- Single: last finisher pays first, even if partners. Double-down: both losing players pay. Maximum single strength, excluding heart-level wildcards; physical ties may be chosen by the paying player. Current level ranks above A and below jokers. If both big jokers are in the obligated single player's hand, or collectively in the two payers' hands, no cards change and the previous first finisher leads.
- Double: higher tribute to first finisher, other to second. For equal rank, the next seat in the game's normal turn order after the first finisher gives to that finisher and leads. Each receiver returns to the player who paid them. In all non-resisted cases, the payer who gave to the first finisher leads.
- Returns: ordinary single strength at most 10 (excludes current level and jokers); if none, any physically tied lowest strength in the enlarged hand. The two returns are only revealed after both choices are locked.
- API: `beginTribute(freshState,{order,matchWon})` (or `nextRound(previous,{tribute:true})`), `tributePending(state)`, `getTributeChoices(state, state.turn)`, `submitTribute(state,state.turn,cardId)`. `validTributeSnapshot` replays staged legal choices against the intact deal on restore. Throughout selection all seats hold exactly 27 cards; transfers commit atomically at the end. During an exchange `turn` is the current selector, normal `play/pass` are blocked, and no made-up passes or plays enter the match history. Exchange details stay available in the table journal.
- Checked all 24 previous finishing orders × 20 seeded fresh deals, including unequal/equal double contributions, single/double resistance and partner-to-partner single contributions. Invalid commands, restored mid-exchange states, missing low returns, lobby/resume, AI waiting behind the modal, and manual return choice have regression coverage. Device-specific rendering must be checked separately.

## R17 · Optional third failed A and certified challenge endgame policy

A challenge is a separate optional classic mode setting; the default does not demote a team. It starts at a new deal, and the current deal's profile remains fixed if the setting changes. A counter is eligible only when the hand is actually played at A and that team was already at A at the start. Both teams may be eligible on a shared A hand; clearing A with a qualifying partnership finish takes precedence and resets the match. A newly reached A is not an attempt. A third failed attempt resets only the eligible failing team to 2; a team may win an individual hand and still fail to clear A. This is the explicitly defined offline club profile, not a claim of tournament certification.

The optional engine field `aFailures:[0..2,0..2]` is absent in legacy/casual state. The result contains updated counters and `demotedTeams`; validate dense counter arrays and recompute the expected result fields with `validAChallengeSnapshot` on restore. Both counter and demotion are committed alongside the credited counts, match levels and last standings in the existing single-key checkpoint. A third failure may result in a lower next level, so the outcome detail reports actual advancement, no advancement or demotion rather than a nominal upgrade number. The local journal preserves the actual outcome and does not confuse an A failure with the “打过 A” achievement.

Difficulty `hard` alone now uses the existing public two-play exit proof as a narrow tactic. It runs only after preserving any immediate whole-hand finish; the proof itself declines if partner currently leads, the hand has fewer than 2 or more than 10 cards, or any unseen partition could plausibly overcall. It considers only own cards, visible ranks and public remaining sizes. Normal/easy keep their previous heuristic. The retained tactic is backed by the counterexample oracle and direct rule tests, not broad superiority claims.

Independent paired evaluation (3,000 games = 1,500 duplicate-deal pairs with candidate's team swapped; hard difficulty, seeds/level/first seat varied) reported **1,506 wins / 1,494 losses** for the narrow candidate, 50.2%. This difference is tiny and not evidence of a generally stronger AI. The reason to retain the tactic is its conservative legal proof and useful endgame behavior, not a statistically demonstrated win-rate increase. The experimental wrapper is not loaded by the APK. Benchmark procedure: `node benchmarks/paired-ai.mjs <frozen-before-engine.mjs> <start> <pair-count> <seed-family> [candidate-snapshot]`; compare exact independent snapshots rather than importing a mutable current engine as both sides.

## R27 · Complete public-pool overcall proof, without looking at hidden hands

The prior coach declined a proof whenever even one other seat held four cards, because it conservatively allowed a bomb. That creates a concrete missed lesson: your hand is the big joker plus ♠3; four distinct public-unseen ranks cannot form any bomb, so the joker can safely regain lead before ♠3. The new `publicCanOvercall(state,seat,combo)` checks every legal ordinary family, same-rank bombs of 4–10, straight flushes and joker bomb. It subtracts actual visible physical cards (own cards and public played cards) from the canonical double deck, tests a candidate's joint rank/suit demands and shared wildcard budget, and limits every hypothetical play to the largest other **public** hand size. Inconsistent visible history or missing deck IDs yields `null` (unknown); `true` means some allocation could beat you, not that a seat definitely holds it. `false` establishes that no allocation respecting the pool and capacities can beat the move. It never reads any hidden card's value, suit or ID. Known tribute destination, passes and psychological guesses are deliberately not used, so the result may abstain unnecessarily but cannot infer secret locations.

The optional coach now uses this proof. Challenge AI keeps its earlier coarse proof first, then tries the expanded proof only when the earlier proof abstained; easy/normal AI, rules profile, saves and all card declarations are unchanged. No broad claim of stronger AI.

Evidence: on 240 deterministic baseline-trajectory rounds and 6,042 2–10-card endgame positions, 117 old proofs became 296 (2.53×; +179, no old proof lost). Each proved position was checked against the actual legal overcalls from all other simulated hands as a **test-only** oracle: zero counterexamples. Nine alternating runs over 180 captured positions yielded coach batch medians 8.70→13.26 ms (average additional ~0.025 ms/position on this Node environment; not a phone measurement). Exhaustive small unseen subsets independently compare proof answers to classification, with dedicated natural/wild/flush/joker/capacity cases covering all ten combination families. Direct hidden-hand proxies throw on any attempted card access, and corrupted visible history prevents a certificate.

Frozen independent paired candidate evaluation: 1,500 duplicate-deal pairs / 3,000 games, 1,510 wins versus 1,490 losses, 10 pairs both won / 0 both lost / 1,490 split, net upgrade difference +42 (235,126 actions). Exact two-sided paired discordance p=0.001953; observed win-rate difference only +0.33 percentage points above 50%, not a universal guarantee. The acceptance threshold fixed before the independent run required positive net upgrades and p<0.05, plus rule regressions and zero proof counterexamples. Reproduce with:

```sh
git show d2db6f9ef7d5b66c83107e63b578972807c2f904:engine.js > /tmp/guandan-r27-baseline.mjs
node benchmarks/public-threat-eval.mjs /tmp/guandan-r27-baseline.mjs coverage 240 r27-proof-coverage
node benchmarks/public-threat-eval.mjs /tmp/guandan-r27-baseline.mjs pairs 1500 r27-frozen-holdout
```

Actual skill sources inspected: [Donchitos/Claude-Code-Game-Studios](https://github.com/Donchitos/Claude-Code-Game-Studios) `balance-check`, pinned abc0de79d6ceb0b5d7aa693945849b3937afbe6a (explicit targets, absent-data honesty and re-evaluation); [obra/superpowers](https://github.com/obra/superpowers) TDD and verification-before-completion pinned 22f0b463e7a5e579904dd6211a520321035526f7. Applied the review process, not their code or shell hooks. The first 5 new coach tests were red on the old engine; the separate challenge-policy fixture was also red with the old policy, then passed after qualification. Real Android timing and human win rates have not been measured.

## R47 · Completed tribute checkpoint audit
A completed exchange used to trust tribute/return record ID strings and the resistance flag without checking their ownership. Restore now reconstructs each 27-card post-exchange hand by combining its current cards with public plays attributed to that seat. Every canonical physical card must occur exactly once. Inverse the return batch and the tribute batch in reverse order, then re-run the same legal exchange commands, comparing leader, pairs, choices and all resulting owners. Resistance is independently re-evaluated on the original deal. Verification mutates only copies; the complete saved deal is used **only** for integrity, never as an AI information source. Existing legitimate V1 snapshots and pending exchanges are unchanged. Three independent red tests caught the old false acceptance of nonexistent/misowned cards, fake resistance and malformed visible card descriptors; all turned green. 159 complete Node tests passed, including every checkpoint through three full genuine tribute/resisted games and all prior 480 progression fixtures.

## R48 · Public tribute ownership narrows an endgame proof
The exchange journal reveals physical cards only after the transfer locks. `publicKnownTribute(state,viewer)` tracks those revealed cards at their final public recipient until they are played; own cards are omitted. A gift immediately returned to its donor has the donor as final owner. Contradictory public facts return null instead of inventing certainty. The coach's `publicCanOvercall` now reserves each other seat's public known cards and remaining free slots: a fixed return in a one-card hand can eliminate an otherwise hypothetical four-card bomb. Joint rank/suit demands use the shared wild budget and only unknown cards can consume a free slot. Hidden arrays contribute lengths only; proxy tests forbid any hidden identity read. Pending exchange choices are not revealed. Normal counts still include all unseen-by-viewer physical cards, not just unknown locations. The already validated hard bot keeps its old public-pool policy (tribute-specific tactical behavior is not promoted without a paired benchmark). Four red tests now pass; 45 genuine tribute rounds checked every relevant public recipient and each certified overcall against actual hidden hands in the test simulator, with zero counterexamples. Complete suite 163 passing. No room-rule or save format change.

## R49 · Classify physical selections with natural-rank pruning
For pair/triple/same-rank bombs, every natural card must share the demanded rank. For 3+2, at most two natural ranks can participate, with at most three naturals of the triple rank and two of the pair rank. Apply these necessary conditions before expensive pattern allocation, keeping the actual wildcard matching and the original ascending declaration traversal/strength ordering. No change to accepted plays, wildcard semantics or AI policy. Added regression fixtures distinguish all 12 wildcard-pair declarations (natural-level pair sorted first), both ambiguous orientations, natural-level sequence and impossible 3-rank house. Before modification an identical 3,600-selection comparison ran 62.22 vs 61.33 ms (noise baseline). Final 9 alternating batches over the same 3,600 real physical selections yielded 94.52→33.67 ms median; deep equality of **every** declaration, physical wildcard mapping and ordering was asserted before timing. Full suite 165 passing. Re-run `node benchmarks/classify-throughput.mjs <frozen-before-engine.mjs>`; these timings are local Node, not device FPS.

## R50 · Bounded exact hand partition for the coach
`exactHandPlan` uses a physical-card bitmask over at most 10 cards, classifies each remaining subset once, then enumerates every legal group containing a fixed pivot and recursively minimizes the remaining count. Since every partition contains exactly one group with that bit, this computes a true minimum count of legal own-hand combinations. It does **not** prove those plays can be led in sequence or win the table. Above ten cards the original greedy decomposition remains fast and labeled `exact:false`; zero cards are exact. `suggestHandPlan` adds only the `exact` flag; state/AI unchanged. A real nine-card seeded fixture improved five groups to three, and 60 independent breadth-first subset oracles agree on every minimum with no reused physical IDs. On 320 separate seeded 2–10-card hands the solver improved 28 partitions, saved 32 groups total (max3 in one hand), never exceeded greedy; local Node median0.105ms, p95 5.53ms, max93.53ms under concurrent work. Not a guaranteed phone frame budget. All 168 Node tests passed, including the three formerly failing regressions. Benchmark: `node benchmarks/min-hand-plan.mjs <snapshot-before-R50-engine.mjs>`.

## R51 · Distinct visible hints and honest exact-plan labels
`distinctHints(moves)` keeps the first physical representation for identical face multisets and declared combination strength/suit/pair rank/wildcard represented multiset. Same-rank different suits and distinct wildcard declarations remain available. It filters **only** the optional UI hint carousel; `getLegalMoves`, manual selections and bot strategy are unchanged. In 180 seeded opening hands, 88,507 legal physical candidate entries became 82,302 visible choices (6,205 duplicate entries removed across 175 of 180 deals; largest single reduction347). UI regression taps first ♠3, then its pair, then ♥4 instead of repeating the second ♠3 copy. The hand decomposition dialog also labels ≤10-card exact group count as 最少 and retains an approximate label above ten; neither promises actual play order or victory. Two newly failing engine tests and one UI cycle test turned green, full suite 171 passing.

## R52 · Calibrated, seat-fair easy difficulty, not arbitrary bad moves
The older 300-pair matrix normal/easy 306–294, hard/normal 318–282, hard/easy 332–268 showed poorly separated beginner and standard profiles. Candidate policies always choosing weakest/shortest ordinary plays made standard win roughly 82–88% in exploration and were rejected as too weak. Frozen acceptance target: standard/easy 60–75% in paired AI self-play, positive upgrade delta, legality, partnership and no hidden cards. The final easy policy chooses the least strength/wildcard cost ordinary response on even **own-seat public action ordinals**; otherwise it retains its former structure-aware heuristic. Whole-hand finish and teammate-control guards run first, so there is no intentional illegal play or arbitrary pass. Normal/hard are unchanged. Serialization and seat rotation reproduce the same actor's decisions.

The first attempt used global move parity; audit found it aliased dealer/team parity, so it was **rejected before release** despite apparently good aggregate pair results. In the same 120 seeded deals stratified by dealer parity, old economical-branch exposure for seats 0/1/2/3 was 91.7/7.2/94.0/3.9% with an even dealer and 5.6/94.5/9.1/94.7% with an odd dealer. Final own-actor cadence yielded 45.3/51.7/47.7/55.9% and 53.4/49.7/53.2/45.0%, respectively (overall 49.46/50.78/50.47/50.35%). The fixed policy repeated the original frozen 600 pairs / 1,200 games at **793–407** standard/easy, 66.08%, 235 both-won,42 both-lost, net +1,001 levels. An independent new 500 pairs produced **673–327**, 67.3%, 204 both-won,31 both-lost, net +906 levels. Those are bot-team comparisons, not promises about humans' win rates. Reproduce with `node benchmarks/difficulty-pairs.mjs <before-engine> normal easy 600 easy-validation-frozen-v1`, `node benchmarks/difficulty-pairs.mjs <before-engine> normal easy 500 seat-fair-pair-v1`, and `node benchmarks/easy-seat-balance.mjs <global-parity-rejected-engine>`. Red fixture demonstrates global parity changed an actor's recommendation when unrelated seats acted; final regression verifies seat rotation and 80 natural games conditional on dealer parity. Four difficulty tests and 207 integrated Node tests passed before release.

## R53 · Explain teammate-leading whole-hand danger, not just remaining counts
`publicFinishThreats(state,viewer,target)` narrows the public rank/suit/tribute constraints to an opponent's exact remaining hand size; it finds ordinary whole-hand responses and 4–10-card whole-hand bombs/flushes/four jokers. It does not mistake a legal partial ordinary overcall for an immediate finish, nor claim the enemy owns an actual combination. `pendingOpponentFinishThreats` further limits to opponents that would still get a response if the player passes; a last responder closing the trick receives no alarming warning about a previously passed opponent. Teammate-leading advice keeps the ordinary pass recommendation and explicitly explains potential risk only when relevant, rather than always implying yielding is best. Three original red tests plus a later red boundary test pass; 55 independent physical-subset oracles and hidden-card proxies confirm exact capacity and no secret reads. Complete 177 Node tests passed. Bot unchanged in this round.

## R54 · Prove a safe cooperative interception, without overstating its value
When the teammate leads, normal advice prefers yielding. If yielding leaves an opponent with a publicly possible immediate whole-hand finish, and an own alternative is provably unbeatable with its remaining cards forming one legal group, the optional coach now explains a **安全抢牌收尾** instead. It identifies the actual physical move and remaining group; no prediction of the opponent's actual held cards, no assumption that this is always the best team strategy, no automatic action. With no certificate, the R53 warning/ordinary yielding remain. New regression executes the recommended real legal play, sees all three other seats unable to beat it, and then finishes on the next free lead. On 300 fixed natural trajectories (half with tribute), 2,228 teammate-leading small-hand positions yielded five proved interceptions and 48 warning-only positions; zero actual hidden-answer counterexamples. This is a narrow tactical lesson, not a frequent event.

The separate hard-bot candidate was rejected rather than counting an underpowered gain: frozen primary 1,500 duplicate-deal pairs / 3,000 games returned **1,505–1,495**, 5 both-won,0 both-lost,1,495 split, net +24 levels, 18 interventions. Exact two-sided p=.0625 fails the predeclared p<.05 positive-upgrade gate. Secondary 500 tribute pairs / 1,000 games returned 501–499, 1 both-won,0 both-lost, net +9, only five interventions; cannot rescue primary after the fact. `benchmarks/partner-intercept.mjs` preserves the reproducible counterfactual, not loaded into the APK. Shipping hard/normal/easy behavior remains R52/R27 as validated. Full suite 178 passing, one new proof scenario red then green; no human win-rate/phone latency claim.

## R97 · Preserve own structure when choosing a legal return tribute
The former bot always returned the lowest admissible card. In 360 audited seeded exchanges there were 285 of 445 return actions where it split a same-rank group despite a legal singleton alternative. `receivedTribute` resolves the already publicly selected gift ID from the canonical deck instead of scanning the giver's hidden hand. `tributeRecommendation` ranks only the actual legal return candidates using own+received gift, penalizing disruption to pairs/triples/bombs and high/wildcard cards. The human exchange modal labels and explains one recommendation while retaining every legal choice and never submitting automatically. Challenge autoplay uses `chooseTributeCard`; standard/easy preserve the old choice. The fixed candidate independently evaluated on 1,200 swapped-deal pairs (2,400 games, rotating previous single/double results and levels) scored **1,280–1,120** (178 both-won,98 both-lost), net +472 levels; 898 of 1,359 candidate-team returns changed. Positive upgrade delta and exact paired discordance p<.05 qualify this narrow hard-only exchange policy. This is AI team-vs-team data, not a human win-rate promise. `node benchmarks/tribute-strategy.mjs 1200 return-frozen-holdout` reproduces it. Two initial red tests went green, hard/easy/normal policy separation and actual modal alternate selection are tested; integrated lane 211 Node tests pass. Real device UX not assessed here.

## R98 · Compare same-maximum tribute choices by suited-run preservation
The payer must still select a maximum legal non-heart-level card. Among equal choices, human `tributeRecommendation` counts distinct legal same-suit five-rank windows with the remaining shared heart-level wildcard count. It compares opportunity shapes, not disjoint guaranteed bombs; no lower tribute rank or prediction of actual play. A pinned real deal has two equally large eligible entities, one retains five flush windows versus four. The choice modal labels the offer (not return) recommendation; all legal alternatives remain. The separate hard AI trial on frozen 1,500 swapped-deal pairs (3,000 games) after R97 changed only 47 of 1,678 candidate-team offers and returned exactly **1,500–1,500**, zero discordant pairs, net +2 levels. No meaningful win evidence, so the actual challenge bot retains its prior offer choice; user-only coaching remains. Run `node benchmarks/tribute-offers.mjs 1500` at this round's snapshot to reproduce. Red-to-green physical legality, hidden-hand proxy and explicit unreleased-policy tests. No broader AI claim.

## R99 · Use the public fact of resistance, not secret joker locations
Resistance publicly establishes that both physical big jokers originated within the obligated payer group. For a single payer, `publicKnownTribute` can identify both remaining big jokers until played; for double resistance it identifies an exact owner only when the viewer's own observation and publicly exhausted seats leave one possible recipient. Otherwise the threat model restricts unplaced big jokers to the two payers collectively, without inventing their individual owner. Known counts still include all physical cards outside the viewer, and the card-count panel separately lists confirmed public ownership and the double-resistance limitation. Contradicted public ownership declines proof. The existing hard bot remains unchanged. Independent audit on 100 natural single-resisted deals found 761 endgame positions with relevant public knowledge and 25 previously spurious whole-hand threats; 50 additional genuine single/double trajectories verify every deduction and no missing actual legal finish. Synthetic red cases now show a nonpayer's one-card hand cannot contain a big joker and a nonpayer's four-card capacity cannot host an impossible four-joker bomb on double resistance. Hidden-card proxy and real UI known-joker disclosure tested. 218 Node tests passing; no claim of generally stronger play.

## R100 · Free-lead warning and legal immediate-tail-safe alternative
In 220 frozen hard rounds, 480 free leads occurred with an opponent down to one/two cards; 40 baseline choices admitted a publicly possible immediate whole-hand opponent response, despite a legal alternative ruling that out. Optional coach `safeLeadAlternative` checks the complete public capacity/known-card model, chooses a safe ordinary play before spending a bomb where possible, and says explicitly that this only prevents immediate whole-hand exit, not later overcalls or a guaranteed win. Existing exact whole-hand / two-play proof takes precedence. A real pinned move-60 state demonstrates a risky pair versus safe ordinary alternative, with hidden-hand proxy and unchanged hard bot tests. The separately evaluated automatic hard policy failed the frozen gate: 1,500 duplicate-deal pairs, **1,507–1,493**, 16 both-won/9 both-lost, net upgrade −53, 370 changed leads. Retain human advisory option only, not the bot candidate. See `benchmarks/safe-lead-candidate.mjs` at this snapshot. Complete 220 Node tests green; no general AI superiority claim.

## R101 · Bomb versus ordinary legal reply: selectable coach comparison
A prior audit found 450 cases across 220 hard rounds where existing hard AI used a bomb despite ordinary replies and all active opponents holding more than five cards. That is not proof of a mistake: extra bomb cost variants +18/+36/+60 each tested on 200 swapped-deal exploratory pairs lost 190–210,185–215,180–220 respectively, with net levels −30/−47/−76. All rejected without a confirmatory holdout. Instead an actual human-facing coach comparison now presents the original bomb recommendation plus a concrete ordinary alternative, preserving firepower with explicit risk of another overcall. One-tap alternative selects the actual physical cards and declaration, never plays automatically; feedback recognizes that choice without labeling it objectively superior. Pinned seed `bomb-coach-ui/0`, move32 is an honest example. Engine legal replay, hidden-data proxy, actual UI preselect–manual play–feedback regressions green, total223 Node passes. Robots unchanged. See `benchmarks/bomb-discipline.mjs` for rejected experiments.

## R102 · Independently validated challenge control-card reservation
Hard versus normal was essentially equal at 501–499 in the stage2 baseline's 500 duplicate-deal pairs. Seven exploratory candidates each used 160 swapped-deal pairs: economy155–165 (+8 levels); partial-pair preservation149–171 (−38); shedding166–154 (+28); control-card conservation175–145 (+95); lighter hand-group cost168–152 (+39); heavier group cost158–162 (−18); increased partner-support weighting156–164 (−25). Select only control-card conservation before independent validation: when every active opponent still holds >5 cards, hard assigns a bounded cost to spending current-level cards/jokers (7 on a reply, 4 on a lead). All card combinations remain legal, immediate finish and proof guards precede scoring, and easy/normal are unchanged.

Frozen confirmation versus old hard: **1,652–1,348** / 3,000 games, 264 both-won and112 both-lost, net +845 upgrade levels; independent comparison versus standard: **909–691** / 1,600 games,186 both-won and77 both-lost, net +570 levels. Both satisfy positive-level and paired p<.05 gates, and challenge now beats standard 56.81% in this AI-team benchmark. Not a human win-rate promise or learned/omniscient AI. `node benchmarks/hard-control-pairs.mjs <pre-R102-frozen-engine.mjs>` reproduces. Red real seed `control-regression/6` at level8 demonstrates a 9–K straight rather than consuming a level8 in 8–Q. Actual R100/R101 teacher examples now replay immutable public legal action prefixes instead of relying on an obsolete AI trajectory. Hidden Proxy, deterministic restore, real teacher/UI sequence and 224 complete Node tests green.

## R103 · Optional deterministic equal-score AI variety
New user setting `variedAIEnabled` (default off, only new deals) freezes `variedAI:true` in the actual save. On exactly equal-scoring ordinary heuristic candidates, `chooseFromLegalMoves` removes identical visible copies and selects one deterministically using only own physical cards, public level and overall action ordinal. No absolute seat index, no secret hands, no mutable RNG state. All old guardrails and proven exits are preserved; absent/false maintains old save shape and fixed teaching scenarios, and the coach intentionally suppresses this variation. A real standard seed (`variation-play/0`, action14) changes three 7s carrying pair A into carrying pair 4, preserving legality and identical recommendation coach. Toggling in an active hand does not affect that hand; resume restores exact choices; malformed values rejected.

Not intended to make AI stronger, only less repetitive while preserving measured quality. On 500 frozen duplicate-deal pairs per profile, the optional mode gave standard 502–498 (3,169 changed selections) and R102 challenge 507–493 (2,803 changed selections, net +24 levels), both within the preregistered ≥47% noninferiority floor. The older hard trial before R102 also gave 505–495. No human enjoyment or win-rate promise. `benchmarks/varied-ai-pairs.mjs 500` reproduces exact current snapshots. Two initially red engine tests and actual setting–new hand–relaunch UI are green; total227 Node passes.

## R104 · Reuse visually distinct hints for the current hand
The optional hint carousel previously cached legal moves but rebuilt their visually distinct representations on every tap. Cache the distinct list alongside the same legal snapshot instead, invalidating on state replacement, move/turn, level, tribute phase, result, physical hand or target change. Repeated taps still rotate every distinct alternative in the original order; rendering/resize does not invalidate the list. The deterministic coach, manual declaration and bot decision path are unchanged. A red UI regression observed three rebuilds for three taps; it now observes exactly one, then another after an actual play/AI response. `node benchmarks/hint-cache.mjs` asserts identical list identities/ordering and aggregate counts over 180 fixed opening hands, 12 taps each, seven alternating batches (88,585 distinct choices across the hands). Median carousel dedup workload fell from 1,106.89 to 100.51 ms, around 11× in local Node; this is a targeted workload, not a measured phone frame or total game latency claim. All 71 UI and 228 full Node tests passed.
