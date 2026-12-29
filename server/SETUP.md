# Turning on Premium

Premium stays hidden until step 6. Never put a key in this repository, in config.js or in a chat.

1. **Host.** Move the app off GitHub Pages to a host that allows commercial apps. In Neon, add the new address to the allowed sign-in domains.
2. **Database.** Run `server/schema.sql` in the Neon SQL editor. It adds ten tables and changes no existing ones.
3. **Stripe.** Create a $7.99 monthly price. In the customer portal settings, turn on cancelling. Start in test mode.
4. **Teller.** Create an application. Keep it in `sandbox` first (sign in with `username` / `password`).
5. **Server.** Deploy `server/` as a Neon Function with the slug `premium`, with these environment variables:

| Name | Value |
|---|---|
| APP_URL | Full address of the app, ending in / |
| APP_ORIGINS | Same address without the path, e.g. https://example.com |
| TOKEN_KEY | Output of `openssl rand -base64 32`. Keep a backup: losing it means everyone relinks their bank |
| STRIPE_SECRET_KEY | From Stripe |
| STRIPE_PRICE_ID | The $7.99 price |
| STRIPE_WEBHOOK_SECRET | From a Stripe webhook sent to `<function URL>/stripe-webhook` for `checkout.session.completed` and `customer.subscription.created`, `.updated`, `.deleted` |
| TELLER_APP_ID, TELLER_SIGNING_KEY | From the Teller dashboard |
| TELLER_ENV | `sandbox`, then `development`, then `production` |
| TELLER_CERT_B64, TELLER_KEY_B64 | Teller certificate and key files, base64 encoded. Not needed in sandbox |
| TELLER_CREDIT_OUT | `positive` or `negative`, see the check below |
| TWELVEDATA_KEY | Optional: market prices. Needs a plan that allows showing prices to customers. Then set `marketPrices:true` in config.js |
| RENTCAST_KEY | Optional: home estimates. Then set `homeValues:true` in config.js |

   Then add a daily schedule trigger with the path `/daily`.
6. **App.** Put the function address in `premium.functionUrl` in config.js and raise the cache number in sw.js.

## Check before real users

- **Credit card signs.** Teller's documentation does not say whether card purchases are positive or negative. Link a real credit card. If purchases appear under "left out" as refunds, set TELLER_CREDIT_OUT to `negative`.
- Buy, cancel and resubscribe in Stripe test mode.
- Update privacy.html. It must say that Premium members' bank name, account names and transactions are stored, that Teller and Stripe process data, how to unlink a bank and how to ask for deletion. If you add an ad network, the "no ads" line must change first.
- Account deletion: remove linked banks in the app first, so Teller stops charging.

# Instant alerts

`server/alerts` is a separate, smaller Neon Function with the slug `alerts`. It needs no keys: it makes its own notification key on first use. Its address goes in `premium.instantUrl` in config.js.

# Confirming emails

New accounts can be asked for a code sent to their email. It uses Neon's own sender, which is free but limits how many emails go out, so move to your own email service before a big launch. It is off until all three steps are done, in this order:

1. Deploy `server/signin` again as the Neon Function `signin`. It now also passes on the two code requests.
2. In Neon, Settings > Better Auth: turn on **Verify at Sign-up** with the method **Verification code**. Leave verification optional, not required, so accounts made earlier can still sign in.
3. Put today's date in `confirmEmail` in config.js and raise the cache number in sw.js.

Accounts made from that date on can't start until they enter the code. Older accounts see a reminder in Settings and are never locked out.
