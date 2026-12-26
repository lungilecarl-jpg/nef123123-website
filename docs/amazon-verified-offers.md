# Verified Amazon prices in NEF123123

The advertising grid shares up to eight product cards across Amazon US, UK and
Germany. Every six hours the store with two cards rotates. Each store receives
eight placements over three complete editions. The source catalogue and the
separate slider use US listings. UK and German cards search the local store
by model or name with its own tracking ID. Only US listings can show US offers.

The homepage displays only an authorized Amazon Creators API price, not a price
scraped from a trending-products page. Product links remain functional when
credentials are absent, a price is restricted/unavailable, or the quote expires.
Only the deployment artifact contains the short-lived price snapshot; it is not
committed to the public repository.

To activate verified pricing, the repository owner must obtain approved US
marketplace Creators API credentials through Amazon Associates Central and add
the following **GitHub Actions repository secrets**:

- `AMAZON_CREATORS_CLIENT_ID`
- `AMAZON_CREATORS_CLIENT_SECRET`

Optionally set the GitHub Actions repository variable
`AMAZON_CREATORS_CREDENTIAL_VERSION` to the issued credential version
(`3.1` by default; `3.2` or `3.3` supported). Do not put secrets in source,
browser code, chat messages, or committed data. The US product feed and API use
`nef123123-20`. The UK and German deals buttons use `nef123123-21` and
`nef12312302-21` respectively. Run the normal Deploy NEF123123 to GitHub Pages
workflow after configuring credentials.

The deploy job requests matching new, available, unrestricted featured offers
in USD, publishes an indicative ZAR conversion from Frankfurter when available,
and displays an API-reported discount only when a matching reference price and
savings amount are present. Quotes expire no later than six hours after retrieval
or at the deal end time (whichever is earlier). The browser rechecks expiry;
unknown amounts never become invented prices or discounts.

Official reference: https://affiliate-program.amazon.com/creatorsapi/docs/en-us/get-started/using-curl
