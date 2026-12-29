/* Cloud sync settings (Neon). These two web addresses are not secrets:
   your data is protected by sign-in and database row-level security. */
window.COMMON_CENTS_CONFIG={
  /* When set, the old github.io address sends everyone to the new one. Turn on only after the new address works. */
  movedTo:"https://sownbudget.com/",
  neon:{
    authUrl:"https://ep-square-mud-bmbv5xok.neonauth.c-18.us-east-1.aws.neon.tech/neondb/auth",
    signinUrl:"https://br-hidden-sunset-bmbpaydy-signin.compute.c-18.us-east-1.aws.neon.tech",
    apiUrl:"https://ep-square-mud-bmbv5xok.apirest.c-18.us-east-1.aws.neon.tech/neondb/rest/v1"
  },
  /* Confirming emails. Empty = off. To turn it on, follow "Confirming emails" in server/SETUP.md, then put today's date here, like "2027-01-05". */
  confirmEmail:"2026-12-29",
  /* Premium. While functionUrl is empty, Premium, bank linking and the banner stay hidden. See server/SETUP.md. */
  /* marketPrices and homeValues: set to true once the server has those keys. */
  premium:{functionUrl:"",instantUrl:"https://br-hidden-sunset-bmbpaydy-alerts.compute.c-18.us-east-1.aws.neon.tech",price:"$7.99",marketPrices:false,homeValues:false}
};
