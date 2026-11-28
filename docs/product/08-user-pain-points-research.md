# User Pain Points: Desk Research

| | |
|---|---|
| Status | v0.1, research done 2026-11-28 (Sprint 1) |
| Related | [Problem statement](02-problem-statement.md) · [Personas](04-user-personas.md) · [Functional requirements](../requirements/functional-requirements.md) · [AI assistant](../requirements/ai-assistant.md) |

## Method and limits

- **Sources**: public Reddit threads (r/HertzRentals, r/EnterpriseCarRental, r/TravelHacks, r/travel, r/personalfinance, r/smallbusiness, r/CarRentalAgencyOwners and others), public consumer-complaint pages, and 2026 surveys about AI customer service. Reddit was searched with Agent Reach; the rest with web search.
- **X (Twitter) was not searched**: it needs a signed-in session, which was not available. It can be added later if the owner signs in to the Agent Reach browser.
- **Limits**: complaint posts are self-selected, so they show *what* goes wrong and how it feels, not *how often*. Nothing here is a statistic about the rental market. The survey figures come from different vendors and samples.

## What renters complain about

| # | Pain point | What people describe | Seen in | FleetOS response |
|---|---|---|---|---|
| UP-1 | **The price changes at the counter** | Prepaid rates changed at pickup; fees charged twice; staff pushing insurance or upgrades; "my $750 overcharge" | r/HertzRentals, r/sanfrancisco, r/TravelHacks, r/travel, r/PuertoRicoTravel | Already designed: quote stored at booking (RULE-14). **New**: RULE-42, nothing is ever added to a booking's price after confirmation in Release 1, including at the counter |
| UP-2 | **"A reservation is not a reservation"** | Arriving to find no cars; reservations cancelled by the location the day before | r/travel (Avis "no cars", Oct 2026), r/HertzRentals, r/EnterpriseCarRental, r/AvisBudgetRentACar | Already designed: specific-vehicle booking and a database constraint against overlaps (PD-01, FR-BKG-004). **New**: FR-BKG-022, if an operator cannot provide the booked car, they must offer an equal or better car at the same price or cancel with a full refund, and the customer is told immediately |
| UP-3 | **Damage claims weeks after return** | Claims for dents nobody noticed, sometimes without photos; renters fighting claims for thousands | r/personalfinance, r/EnterpriseCarRental, r/TravelHacks, r/legaladvicecanada | Damage claims are out of scope. **New**: FR-BKG-023, condition photos and notes recorded at pickup and return, visible to the customer on the booking, so both sides have evidence |
| UP-4 | **Deposits and refunds that never arrive** | Holds turned into charges; refunds "still pending" for weeks; support not answering | Consumer-complaint pages (many operators), community forums | FleetOS takes no deposits (out of scope). Refund status is visible (FR-PAY-008). **New**: FR-PAY-016, the refund email and booking page state the refund amount, the date it was issued and the usual bank processing time |
| UP-5 | **Long counter queues** | 1.5-hour queues at airport counters; "only use contactless pickup" | r/mildlyinfuriating (Logan), r/nationalCarRental (IAH), r/Austin | Declarations are done at booking (RULE-16) and pickup is one step for staff (FR-BKG-016). **New**: FR-BKG-024 (*Could*), customer taps "I've arrived" and staff see it in the today view |
| UP-6 | **Unclear what is included** | Surprise insurance, tolls and fuel charges | r/legal, r/TravelHacks | Release 1 has no extras or fees. The booking page and confirmation list clearly what is included and that nothing else will be charged (part of RULE-42) |

## What small rental operators complain about

| # | Pain point | What people describe | Seen in | FleetOS response |
|---|---|---|---|---|
| OP-1 | **Double bookings from notebooks and spreadsheets** | "My whole system is a notebook"; staff breaking the spreadsheet; double-booking described as an early, embarrassing mistake | r/SmallBusinessPH, r/smallbusiness, r/CarRentalAgencyOwners, r/Entrepreneurs | Core of the product (problem P-O1, BR-03) |
| OP-2 | **Bookings arrive through calls, messages and email** | No single place for reservations | r/SaaS, r/ridesrentalsoftware | One booking system; operators can see every booking in one list (FR-OPS-004) |
| OP-3 | **Tools that are hard for staff** | Staff break shared tools; operators want something simple | r/smallbusiness | Staff role with a narrow, simple counter screen (persona P4, FR-OPS-001) |

These confirm the [problem statement](02-problem-statement.md) rather than change it.

## What people say about AI customer service

| # | Finding | Source | FleetOS response |
|---|---|---|---|
| AI-1 | 87% of customers say a company using AI for service must offer access to a human | Gartner survey of 3,566 customers, Aug 2026 | AI-P6 and FR-AI-007. **New**: FR-AI-015, a "talk to a person" option is visible in the assistant at all times, never hidden behind the bot |
| AI-2 | About a third of customers have to repeat themselves after being handed from a bot to a human | Five9 report, via CMSWire | FR-AI-007 already passes a summary; **new** acceptance check that the support case contains the booking references and the user's question |
| AI-3 | Bots fail on complex questions and trap users in loops | Berkeley CMR 2026; Forrester via TechCrunch | **New**: FR-AI-016, after two answers that do not resolve the question (user says so or rephrases), the assistant offers a person instead of trying again |
| AI-4 | AI support can resolve issues without making people like the company more | Gladly 2026 report | The assistant's success is measured by task completion and time saved (NFR-AI-004), not by how many tickets it deflects |

## Sources

Reddit (via Agent Reach):
- [Rental rate changed at pickup and double charged (r/HertzRentals)](https://www.reddit.com/r/HertzRentals/comments/1gpianv/rental_rate_changed_at_pickup_double_charged_for/)
- [Hidden fees, $750 overcharge at SFO (r/sanfrancisco)](https://www.reddit.com/r/sanfrancisco/comments/1c9muzi/beware_hidden_fees_my_750_overcharge_nightmare/)
- [Did I get upsold on my rental car? (r/TravelHacks)](https://www.reddit.com/r/TravelHacks/comments/1qf0ejo/did_i_get_upsold_on_my_rental_car/)
- [Avoid Goldcar (r/travel)](https://www.reddit.com/r/travel/comments/1sg9dzg/avoid_goldcar/)
- [Car rental hidden fees (r/PuertoRicoTravel)](https://www.reddit.com/r/PuertoRicoTravel/comments/1muugk6/car_rental_hidden_fees/)
- [Avis no cars nightmare (r/travel)](https://www.reddit.com/r/travel/comments/1xf3xsw/avis_no_cars_nightmare/)
- [Reservation is not a reservation (r/HertzRentals)](https://www.reddit.com/r/HertzRentals/comments/1jc3tso/reservation_is_not_a_reservation/)
- [No cars available despite reservation (r/HertzRentals)](https://www.reddit.com/r/HertzRentals/comments/1sjknuq/no_cars_available_despite_reservation/)
- [Reservations getting cancelled (r/AvisBudgetRentACar)](https://www.reddit.com/r/AvisBudgetRentACar/comments/1xi1v4m/reservations_getting_cancelled_left_and_right/)
- [No car available (r/EnterpriseCarRental)](https://www.reddit.com/r/EnterpriseCarRental/comments/1qiopc8/no_car_available/)
- [Disputing a $6000 damage claim without photos (r/EnterpriseCarRental)](https://www.reddit.com/r/EnterpriseCarRental/comments/1nfbzsa/us_disputing_6000_rental_car_damage_claim_without/)
- [Damage claim weeks later for a tiny dent (r/TravelHacks)](https://www.reddit.com/r/TravelHacks/comments/1u8ialj/received_a_rental_car_damage_claim_weeks_later/)
- [Hertz blaming me for rental damage (r/personalfinance)](https://www.reddit.com/r/personalfinance/comments/1k0m437/hertz_blaming_me_for_rental_damage/)
- [1.5-hour line at Avis, Logan Airport (r/mildlyinfuriating)](https://www.reddit.com/r/mildlyinfuriating/comments/1ps8w9e/the_112_hr_long_line_at_avis_car_rental_at_430pm/)
- [IAH is a nightmare (r/nationalCarRental)](https://www.reddit.com/r/nationalCarRental/comments/1x4nj1q/iah_is_a_nightmare/)
- [How I stopped double-booking cars (r/CarRentalAgencyOwners)](https://www.reddit.com/r/CarRentalAgencyOwners/comments/1rhr2co/how_i_stopped_doublebooking_cars_in_my_small/)
- [Staff keep breaking our spreadsheet backend (r/smallbusiness)](https://www.reddit.com/r/smallbusiness/comments/1ttcndt/our_rental_side_business_is_growing_but_my_staff/)
- [Advice on car rental software (r/SmallBusinessPH)](https://www.reddit.com/r/SmallBusinessPH/comments/1u8dmsc/advice_on_car_rental_softwaretool/)
- [Why does scaling a car rental business feel so messy in 2026? (r/Entrepreneurs)](https://www.reddit.com/r/Entrepreneurs/comments/1u5h9dn/why_does_scaling_a_car_rental_business_still_feel/)

Web:
- [Deposit refund complaints (Sikayetvar, several operators)](https://www.sikayetvar.com/en/sixt-us/sixt-has-not-released-my-368-rental-car-deposit)
- [Car rental deposit refund, how long? (Monzo community)](https://community.monzo.com/t/car-rental-deposit-refund-how-long/101187)
- [Gartner: 87% say AI customer service must offer a human (Aug 2026)](https://www.gartner.com/en/newsroom/press-releases/2026-08-04-gartner-survey-finds-87-percent-of-customers-say-companies-using-genai-for-customer-service-must-provide-access-to-a-human-agent0)
- [Chatbot frustration is real (Berkeley CMR, Apr 2026)](https://cmr.berkeley.edu/2026/04/chatbot-frustration-is-real-hidden-costs-and-best-practices/)
- [Contact center leaders (CMSWire, Five9 figures)](https://www.cmswire.com/contact-center/contact-center-leaders-you-have-10-minutes/)
- [AI customer service and brand loyalty (eMarketer, Gladly figures)](https://www.emarketer.com/content/ai-customer-service-resolves-issues-fails-build-brand-loyalty)
