export interface OutreachLeadPreset {
  id: string;
  businessName: string;
  ownerName: string;
  area: string;
  inZoneZip: string;
  routeCity: string;
  routeDay: string;
  routeWindow: string;
  outOfZoneZip: string;
  channel: string;
  igHandle: string;
  email: string;
  phone: string;
  website: string;
  bookingSignal: string;
  coldDm: string;
  followUpDay3: string;
  followUpDay7: string;
  defaultStatus: string;
  notes: string;
}

export const OUTREACH_LEAD_PRESETS: OutreachLeadPreset[] = [
  {
    id: "am-grooms",
    businessName: "A.M. Grooms",
    ownerName: "Angie",
    area: "Palm Beach County, FL",
    inZoneZip: "33401",
    routeCity: "West Palm Beach, FL",
    routeDay: "Tuesday",
    routeWindow: "10:00 AM - 2:00 PM",
    outOfZoneZip: "90210",
    channel: "Instagram DM",
    igHandle: "@a.m_grooms",
    email: "",
    phone: "561-856-1362",
    website: "Netlify site (see IG @a.m_grooms)",
    bookingSignal: "Lightweight netlify.app site; bookings always handled via text",
    coldDm:
      "Hey Angie - love your Palm Beach setup with A.M. Grooms! Saw on your site that bookings are always handled via text - sounds like a lot of evening ping-pong after grooming all day. I built a 45-sec demo showing a lightweight link that grabs coat photos + zip code + card-on-file before you reply (no bulky CRM). Want me to drop it here?",
    followUpDay3:
      "Hey Angie, no rush - if evening text tag isn't a headache right now, totally ignore me. If you do want to try the live test link (takes 30 seconds on your phone), I'm happy to drop it!",
    followUpDay7:
      "Last note from me Angie - want me to close the loop on that booking demo, or save it for after your next busy stretch?",
    defaultStatus: "To Contact",
    notes: "",
  },
  {
    id: "desert-dogs-boise",
    businessName: "Desert Dogs Mobile Grooming LLC (Boise)",
    ownerName: "Desert Dogs Team",
    area: "Boise, ID & nearby areas",
    inZoneZip: "83702",
    routeCity: "North End / Downtown Boise, ID",
    routeDay: "Tuesday",
    routeWindow: "10:00 AM - 2:00 PM",
    outOfZoneZip: "83699",
    channel: "Instagram DM",
    igHandle: "@desertdogsgrooming",
    email: "",
    phone: "208-807-7369",
    website: "https://www.instagram.com/desertdogsgrooming/",
    bookingSignal: "IG bio states 'Message to book now'; links only to Facebook (no MoeGo/portal)",
    coldDm:
      "Hey! Love your work with Desert Dogs across Boise - respect all the skin/coat care & safety certs you've stacked too. Saw your bio says Message to book now - do you end up spending your evenings going back and forth in DMs just to get breed, coat photos, and Boise/Meridian locations? I put together a quick 45-sec interactive demo built for Boise zip codes that grabs coat photos, blocks out-of-radius drives, and locks a 24h no-show policy in one link (no bulky CRM). Want me to drop it here?",
    followUpDay3:
      "Hey! No rush at all - if DM scheduling isn't eating up your nights right now, totally ignore me. Happy to send the 30-sec Boise phone demo link anytime if you're curious!",
    followUpDay7:
      "Last note from me - want me to close the loop on that Boise booking demo, or save it for after your next busy stretch?",
    defaultStatus: "Ready to Send",
    notes: "Send by 7:00 AM Boise MST. Demo preset: /?preset=desert-dogs-boise",
  },
  {
    id: "desert-dogs",
    businessName: "Desert Dogs Mobile Grooming (AZ)",
    ownerName: "Maddison Hess",
    area: "Phoenix East Valley, AZ",
    inZoneZip: "85201",
    routeCity: "Mesa / East Valley, AZ",
    routeDay: "Wednesday",
    routeWindow: "10:00 AM - 2:00 PM",
    outOfZoneZip: "85399",
    channel: "FB/IG DM or site form",
    igHandle: "",
    email: "",
    phone: "(623) 755-1401",
    website: "https://desertdogsaz.com",
    bookingSignal: "Asks clients to manually text a photo, breed/weight, and cross-streets for a price & slot",
    coldDm:
      "Hey Maddison - love how clean Desert Dogs is across the East Valley. Noticed you ask clients to text a photo, breed/weight, and cross-streets for every quote. Must eat up your evenings manually sorting zip codes. I recorded a 45-sec demo that turns that exact text flow into an instant auto-screening link (no MoeGo bloat). Open to me sending it?",
    followUpDay3:
      "Hey Maddison, no rush - if evening text tag isn't a headache right now, totally ignore me. If you do want to try the live test link (takes 30 seconds on your phone), I'm happy to drop it!",
    followUpDay7:
      "Last note from me Maddison - want me to close the loop on that booking demo, or save it for after your next busy stretch?",
    defaultStatus: "To Contact",
    notes: "",
  },
  {
    id: "diamond-paws",
    businessName: "Diamond Paws Mobile Grooming",
    ownerName: "Diamond Paws Team",
    area: "West Palm Beach, FL",
    inZoneZip: "33405",
    routeCity: "South West Palm Beach, FL",
    routeDay: "Tuesday",
    routeWindow: "10:00 AM - 2:00 PM",
    outOfZoneZip: "33199",
    channel: "Instagram DM",
    igHandle: "@_diamondpaws",
    email: "",
    phone: "(561) 714-1874",
    website: "https://diamondpawsgrooming.com",
    bookingSignal: "By appointment via phone call/text - no booking portal",
    coldDm:
      "Hey! Love the luxury door-to-door work you're doing in West Palm Beach. Saw you book by call/text - quick question: do you lose inquiries while you're inside the van with the dryer running? I put together a 45-sec demo of an auto text-back + coat-photo intake link built specifically for solo vans. Want me to send it over?",
    followUpDay3:
      "Hey, no rush - if evening text tag isn't a headache right now, totally ignore me. If you do want to try the live test link (takes 30 seconds on your phone), I'm happy to drop it!",
    followUpDay7:
      "Last note from me - want me to close the loop on that booking demo, or save it for after your next busy stretch?",
    defaultStatus: "To Contact",
    notes: "",
  },
  {
    id: "yza-pet-spa",
    businessName: "Yza Pet Spa",
    ownerName: "Yza Team",
    area: "Massachusetts",
    inZoneZip: "02116",
    routeCity: "Back Bay, Boston, MA",
    routeDay: "Tuesday",
    routeWindow: "10:00 AM - 2:00 PM",
    outOfZoneZip: "01299",
    channel: "Instagram DM",
    igHandle: "@yzapetspa",
    email: "",
    phone: "",
    website: "https://linktr.ee/yzapetspa",
    bookingSignal: "Promotes 'DM to book' directly from Linktree/IG",
    coldDm:
      "Hey! Really clean work on Yza Pet Spa - saw your Linktree says DM to book. Do you end up spending your nights messaging back and forth just to get breed, coat condition, and location? I made a quick 45-sec demo of a 1-link intake that qualifies dogs + locks in a 24h no-show policy automatically. Want to see it?",
    followUpDay3:
      "Hey, no rush - if evening DM tag isn't a headache right now, totally ignore me. If you do want to try the live test link (takes 30 seconds on your phone), I'm happy to drop it!",
    followUpDay7:
      "Last note from me - want me to close the loop on that booking demo, or save it for after your next busy stretch?",
    defaultStatus: "To Contact",
    notes: "",
  },
  {
    id: "reeses-luxury",
    businessName: "Reese's Luxury Mobile Grooming",
    ownerName: "Reese's Team",
    area: "Austin, TX",
    inZoneZip: "78704",
    routeCity: "South Austin, TX",
    routeDay: "Tuesday",
    routeWindow: "10:00 AM - 2:00 PM",
    outOfZoneZip: "78699",
    channel: "Instagram DM / Email",
    igHandle: "@reeses.luxury.mobile.grooming",
    email: "admin@reesespetsitting.com",
    phone: "(512) 529-8203",
    website: "https://reesesluxurymobilegrooming.com",
    bookingSignal: "Custom site forms + text line (no MoeGo)",
    coldDm:
      "Hey! Love the quiet, cage-free Mercedes van setup in Austin. Saw you're using custom site forms + text - I built a 45-sec demo showing how to automatically filter out bad zip codes, grab matting photos upfront, and lock a card-on-file before confirming (without forcing a bloated CRM). Open to checking it out?",
    followUpDay3:
      "Hey, no rush - if evening text tag isn't a headache right now, totally ignore me. If you do want to try the live test link (takes 30 seconds on your phone), I'm happy to drop it!",
    followUpDay7:
      "Last note from me - want me to close the loop on that booking demo, or save it for after your next busy stretch?",
    defaultStatus: "To Contact",
    notes: "",
  },
  {
    id: "gold-tampa",
    businessName: "Mobile Pet Grooming Gold",
    ownerName: "Gold Team",
    area: "Tampa, FL",
    inZoneZip: "33606",
    routeCity: "South Tampa, FL",
    routeDay: "Tuesday",
    routeWindow: "10:00 AM - 2:00 PM",
    outOfZoneZip: "34699",
    channel: "Instagram DM / Email",
    igHandle: "@mobilepetgroominggold",
    email: "info@mobilepetgroominggold.com",
    phone: "(813) 524-0840",
    website: "https://mobilepetgroominggold.com",
    bookingSignal: "Books via call, text, or WhatsApp",
    coldDm:
      "Hey! Great presence across Hillsborough County - noticed clients can call, text, or WhatsApp you to book. Handling 3 channels while grooming solo usually turns into late-night admin. I built a 45-sec demo that funnels every inquiry through one quick coat-photo + zip-day link. Mind if I drop the quick video here?",
    followUpDay3:
      "Hey, no rush - if evening text tag isn't a headache right now, totally ignore me. If you do want to try the live test link (takes 30 seconds on your phone), I'm happy to drop it!",
    followUpDay7:
      "Last note from me - want me to close the loop on that booking demo, or save it for after your next busy stretch?",
    defaultStatus: "To Contact",
    notes: "",
  },
  {
    id: "glowing-spa",
    businessName: "Glowing Mobile Pet Spa",
    ownerName: "Glowing Spa Team",
    area: "Raleigh, NC",
    inZoneZip: "27609",
    routeCity: "North Raleigh, NC",
    routeDay: "Wednesday",
    routeWindow: "10:00 AM - 2:00 PM",
    outOfZoneZip: "27599",
    channel: "Instagram DM",
    igHandle: "@glowingmobilepetspa",
    email: "",
    phone: "919-438-3346",
    website: "https://glowingmobilepetspa.com",
    bookingSignal: "Uses Squarespace/Acuity (lacks zip-route gating & coat-photo triage)",
    coldDm:
      "Hey! Love the 1-on-1 consultative vibe you've built in Raleigh. Noticed you're on Squarespace/Acuity - Acuity's great, except it doesn't gate bookings by neighborhood route day or grab coat/matting photos on a missed call. I put together a 45-sec walkthrough of a tiny add-on that fixes just that. Want me to send it?",
    followUpDay3:
      "Hey, no rush - if missed calls/routing aren't a headache right now, totally ignore me. If you do want to try the live test link (takes 30 seconds on your phone), I'm happy to drop it!",
    followUpDay7:
      "Last note from me - want me to close the loop on that booking demo, or save it for after your next busy stretch?",
    defaultStatus: "To Contact",
    notes: "",
  },
  {
    id: "what-the-fluff",
    businessName: "What The Fluff Mobile Grooming",
    ownerName: "Fluff Team",
    area: "Houston, TX",
    inZoneZip: "77007",
    routeCity: "The Heights, Houston, TX",
    routeDay: "Wednesday",
    routeWindow: "10:00 AM - 2:00 PM",
    outOfZoneZip: "77399",
    channel: "Email",
    igHandle: "",
    email: "WhatthefluffMG@gmail.com",
    phone: "713-562-6443",
    website: "https://whatthefluffmobilegrooming.com",
    bookingSignal: "Family-owned van; Gmail + manual text line for special requests",
    coldDm:
      "Hey team - love the family-owned vibe at What The Fluff. Saw your site uses a text line for special requests/two-person jobs. Usually those turn into endless back-and-forth while you're inside the van. I recorded a 45-sec video showing a lightweight link that collects breed, coat photos, cross-streets, and a 24h cancel policy before it hits your calendar - no full CRM switch. Worth sending the link?",
    followUpDay3:
      "Hey team, no rush - if evening text tag isn't a headache right now, totally ignore me. If you do want to try the live test link (takes 30 seconds on your phone), I'm happy to send it over!",
    followUpDay7:
      "Last note from me - want me to close the loop on that booking demo, or save it for after your next busy stretch?",
    defaultStatus: "To Contact",
    notes: "",
  },
  {
    id: "paws-r-us",
    businessName: "Paws R Us In-Home Mobile Grooming",
    ownerName: "Jayme Grossman-Neri",
    area: "Phoenix Metro, AZ",
    inZoneZip: "85251",
    routeCity: "Scottsdale, AZ",
    routeDay: "Tuesday",
    routeWindow: "10:00 AM - 2:00 PM",
    outOfZoneZip: "85399",
    channel: "Email",
    igHandle: "",
    email: "jayme@pawsrusmobile.com",
    phone: "(480) 744-4053",
    website: "https://pawsrusmobile.com",
    bookingSignal: "Owner-operated; direct founder email",
    coldDm:
      "Hi Jayme - really respect what you and Lou built with Paws R Us across Phoenix. When you're hands-on with a dog, how are you catching calls/requests without spending evenings on phone tag? I built a 45-sec demo of an automated link that checks zip codes, grabs coat photos, and protects 24h cancellations alongside your current calendar. Open to me sending it over?",
    followUpDay3:
      "Hi Jayme, no rush - if phone tag isn't a headache right now, totally ignore me. If you do want to try the live test link (takes 30 seconds on your phone), I'm happy to drop it!",
    followUpDay7:
      "Last note from me Jayme - want me to close the loop on that booking demo, or save it for after your next busy stretch?",
    defaultStatus: "To Contact",
    notes: "",
  },
  {
    id: "valley-mobile",
    businessName: "The Valley Mobile Grooming",
    ownerName: "Valley Team",
    area: "Phoenix, AZ",
    inZoneZip: "85201",
    routeCity: "Phoenix / Mesa, AZ",
    routeDay: "Wednesday",
    routeWindow: "10:00 AM - 2:00 PM",
    outOfZoneZip: "85399",
    channel: "Instagram DM / Email",
    igHandle: "@thevalleymobilegrooming",
    email: "Info@thevalleygrooming.com",
    phone: "(602) 888-2209",
    website: "https://thevalleymobilegrooming.com",
    bookingSignal: "Independent Phoenix mobile spa",
    coldDm:
      "Hey! Love your Phoenix mobile grooming brand. Quick question - when you're inside the van and can't pick up, are missed callers going to voicemail (most hang up without leaving one)? I made a 45-sec demo of an instant missed-call catch + coat-photo intake link built for small mobile setups. Want me to drop it here?",
    followUpDay3:
      "Hey, no rush - if missed calls aren't a headache right now, totally ignore me. If you do want to try the live test link (takes 30 seconds on your phone), I'm happy to drop it!",
    followUpDay7:
      "Last note from me - want me to close the loop on that booking demo, or save it for after your next busy stretch?",
    defaultStatus: "To Contact",
    notes: "",
  },
  {
    id: "wild-grace",
    businessName: "Wild Grace Mobile Pet Spa",
    ownerName: "Wild Grace Team",
    area: "Tracy / Livermore, CA",
    inZoneZip: "95376",
    routeCity: "Tracy, CA",
    routeDay: "Tuesday",
    routeWindow: "9:30 AM - 1:30 PM",
    outOfZoneZip: "95299",
    channel: "Email",
    igHandle: "",
    email: "info@wildgracepetspa.com",
    phone: "(209) 200-4014",
    website: "https://wildgracepetspa.com",
    bookingSignal: "Serves Tracy, Livermore, Mountain House, Lathrop, Manteca",
    coldDm:
      "Hi there - saw Wild Grace covers Tracy, Livermore, Mountain House, Lathrop, and Manteca. That's a wide map for a mobile van. I built a 45-sec demo showing a lightweight booking link that matches each new inquiry to the right city day and grabs coat photos upfront - without migrating off your current calendar. Want me to send it?",
    followUpDay3:
      "Hi there, no rush - if route scheduling isn't a headache right now, totally ignore me. If you do want to try the live test link (takes 30 seconds on your phone), I'm happy to send it!",
    followUpDay7:
      "Last note from me - want me to close the loop on that booking demo, or save it for after your next busy stretch?",
    defaultStatus: "To Contact",
    notes: "",
  },
  {
    id: "raise-the-wuff",
    businessName: "Raise The Wuff Mobile Grooming",
    ownerName: "Charity & team",
    area: "San Diego, CA",
    inZoneZip: "92103",
    routeCity: "Hillcrest, San Diego, CA",
    routeDay: "Thursday",
    routeWindow: "10:30 AM - 2:30 PM",
    outOfZoneZip: "92099",
    channel: "Instagram DM",
    igHandle: "@raisethewuffdoggrooming",
    email: "",
    phone: "(888) 447-8833",
    website: "https://raisethewuffdoggrooming.com",
    bookingSignal: "Website contact form only (no MoeGo portal)",
    coldDm:
      "Hey Charity! Love what you and the team built in San Diego. Saw your site currently routes requests through a contact form - usually that means chasing photos, zip codes, and confirmations manually later that night. I built a 45-sec demo showing how to automate that screening + lock in a 24h cancellation hold in one link. Open to checking it out?",
    followUpDay3:
      "Hey Charity, no rush - if evening form follow-ups aren't a headache right now, totally ignore me. If you do want to try the live test link (takes 30 seconds on your phone), I'm happy to drop it!",
    followUpDay7:
      "Last note from me Charity - want me to close the loop on that booking demo, or save it for after your next busy stretch?",
    defaultStatus: "To Contact",
    notes: "",
  },
];
