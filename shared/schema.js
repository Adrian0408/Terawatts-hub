/* Terawatts Hub: table schemas.
 * Every table is a list of fields. The importer uses `s` (synonyms) to recognize columns.
 * t = type: text | long | number | date | select | money
 */
(function (root) {
  var TW = (root.TW = root.TW || {});

  var SUBTEAMS = ["Captains", "Mechanical", "Electrical", "Programming", "CAD", "Business", "Social Media", "Outreach", "Strategy & Scouting", "Safety", "Not assigned"];

  TW.SCHEMAS = {
    students: {
      label: "Students", icon: "S", blurb: "Everyone on the roster, with school and subteam.",
      fields: [
        { k: "first_name", l: "First name", t: "text", req: 1, s: ["first", "firstname", "fname", "given name", "student first name", "student"] },
        { k: "last_name", l: "Last name", t: "text", s: ["last", "lastname", "lname", "surname", "family name"] },
        { k: "grade", l: "Grade", t: "select", o: ["9", "10", "11", "12", "Alumni", "Other"], s: ["grade", "grade level", "year", "class of"] },
        { k: "school", l: "School", t: "text", s: ["school", "high school", "campus", "school name"] },
        { k: "zip", l: "ZIP code", t: "text", s: ["zip", "zipcode", "zip code", "postal"] },
        { k: "subteam", l: "Subteam", t: "select", o: SUBTEAMS, s: ["subteam", "sub team", "team", "department", "group", "role"] },
        { k: "status", l: "Status", t: "select", o: ["Active", "Recruit", "Inactive", "Alumni"], s: ["status", "active", "state"] },
        { k: "joined", l: "Joined", t: "date", s: ["joined", "join date", "start date", "date joined", "signup date", "sign up"] },
        { k: "forms_done", l: "Forms complete", t: "select", o: ["Yes", "No", "Partial"], s: ["forms", "forms done", "paperwork", "permission slip", "consent", "waiver"] },
        { k: "notes", l: "Notes", t: "long", s: ["notes", "comments", "note", "remarks"] }
      ],
      list: ["first_name", "last_name", "grade", "school", "subteam", "status"]
    },
    people: {
      label: "Mentors & Volunteers", icon: "M", blurb: "Mentors, alumni, volunteers, board, parents, and sponsor contacts.",
      fields: [
        { k: "name", l: "Name", t: "text", req: 1, s: ["name", "full name", "mentor", "volunteer", "contact"] },
        { k: "role", l: "Role", t: "select", o: ["Mentor", "Alumni mentor", "Volunteer", "Board", "Parent", "Sponsor contact", "Teacher"], s: ["role", "type", "title", "position"] },
        { k: "organization", l: "Organization", t: "text", s: ["organization", "organisation", "company", "employer", "org", "affiliation"] },
        { k: "email", l: "Email", t: "text", s: ["email", "e-mail", "email address", "mail"] },
        { k: "phone", l: "Phone", t: "text", s: ["phone", "cell", "mobile", "telephone", "phone number"] },
        { k: "skills", l: "Skills", t: "text", s: ["skills", "expertise", "specialty", "strengths", "area"] },
        { k: "status", l: "Status", t: "select", o: ["Active", "Occasional", "Inactive"], s: ["status"] },
        { k: "joined", l: "Joined", t: "date", s: ["joined", "start date", "date joined"] },
        { k: "notes", l: "Notes", t: "long", s: ["notes", "comments", "remarks"] }
      ],
      list: ["name", "role", "organization", "email", "status"]
    },
    attendance: {
      label: "Attendance & Hours", icon: "A", blurb: "Who showed up, for what, and how many hours.",
      fields: [
        { k: "date", l: "Date", t: "date", req: 1, s: ["date", "day", "when", "meeting date", "session date"] },
        { k: "person_type", l: "Person type", t: "select", o: ["Student", "Mentor", "Volunteer", "Guest"], s: ["person type", "type of person", "attendee type", "category"] },
        { k: "person", l: "Person", t: "text", req: 1, s: ["person", "name", "attendee", "student", "member", "who", "participant"] },
        { k: "activity", l: "Activity", t: "select", o: ["Meeting", "Workshop", "Build session", "Outreach", "Competition", "Literacy session", "Fundraiser", "Other"], s: ["activity", "event", "session", "meeting", "type", "what"] },
        { k: "hours", l: "Hours", t: "number", s: ["hours", "hrs", "duration", "time", "hours worked", "volunteer hours", "service hours"] },
        { k: "notes", l: "Notes", t: "long", s: ["notes", "comments"] }
      ],
      list: ["date", "person", "person_type", "activity", "hours"]
    },
    literacy: {
      label: "Literacy Programs", icon: "L", blurb: "Reading sessions, books given out, and learning outcomes for grant reports.",
      fields: [
        { k: "date", l: "Date", t: "date", req: 1, s: ["date", "session date", "day"] },
        { k: "site", l: "Site", t: "text", s: ["site", "location", "school", "venue", "library", "where"] },
        { k: "program", l: "Program", t: "text", s: ["program", "programme", "workshop", "curriculum", "activity", "session"] },
        { k: "students_served", l: "Students served", t: "number", s: ["students served", "participants", "children", "kids", "attendance", "attendees", "students", "youth served", "served"] },
        { k: "volunteers", l: "Volunteers", t: "number", s: ["volunteers", "tutors", "readers", "mentors", "staff"] },
        { k: "books_distributed", l: "Books given", t: "number", s: ["books", "books given", "books distributed", "books donated", "books handed out"] },
        { k: "hours", l: "Hours", t: "number", s: ["hours", "hrs", "duration", "length"] },
        { k: "grade_level", l: "Grade level", t: "text", s: ["grade level", "grades", "age group", "ages"] },
        { k: "pre_score", l: "Pre score", t: "number", s: ["pre", "pre score", "pretest", "baseline", "before"] },
        { k: "post_score", l: "Post score", t: "number", s: ["post", "post score", "posttest", "after", "outcome"] },
        { k: "notes", l: "Notes", t: "long", s: ["notes", "comments", "observations"] }
      ],
      list: ["date", "site", "program", "students_served", "books_distributed", "hours"]
    },
    events: {
      label: "Events & Outreach", icon: "E", blurb: "Demos, recruiting visits, competitions, fundraisers, and community events.",
      fields: [
        { k: "date", l: "Date", t: "date", req: 1, s: ["date", "event date", "day", "when"] },
        { k: "name", l: "Event", t: "text", req: 1, s: ["event", "event name", "name", "title"] },
        { k: "type", l: "Type", t: "select", o: ["Demo", "Recruiting", "Competition", "Workshop", "Fundraiser", "Community", "Other"], s: ["type", "category", "kind"] },
        { k: "location", l: "Location", t: "text", s: ["location", "place", "venue", "site", "where", "city"] },
        { k: "attendees", l: "Attendees", t: "number", s: ["attendees", "attendance", "turnout", "people", "crowd"] },
        { k: "students_reached", l: "Students reached", t: "number", s: ["students reached", "youth reached", "reached", "kids reached", "students"] },
        { k: "volunteers", l: "Team members present", t: "number", s: ["volunteers", "team members", "staff", "members present"] },
        { k: "notes", l: "Notes", t: "long", s: ["notes", "comments", "outcome"] }
      ],
      list: ["date", "name", "type", "location", "attendees", "students_reached"]
    },
    grants: {
      label: "Grants & Sponsors", icon: "G", blurb: "Every funder, ask, award, deadline, and report due date.",
      fields: [
        { k: "funder", l: "Funder", t: "text", req: 1, s: ["funder", "sponsor", "grantor", "organization", "company", "foundation", "donor", "name"] },
        { k: "program", l: "Grant / program", t: "text", s: ["grant", "program", "fund", "opportunity", "title"] },
        { k: "requested", l: "Requested ($)", t: "money", s: ["requested", "ask", "amount requested", "request", "proposed"] },
        { k: "awarded", l: "Awarded ($)", t: "money", s: ["awarded", "amount awarded", "award", "received", "amount", "gift", "grant amount", "donation"] },
        { k: "status", l: "Status", t: "select", o: ["Idea", "Drafting", "Submitted", "Awarded", "Declined", "Reporting", "Closed"], s: ["status", "stage", "state"] },
        { k: "deadline", l: "Deadline", t: "date", s: ["deadline", "due", "due date", "apply by", "application due"] },
        { k: "report_due", l: "Report due", t: "date", s: ["report due", "reporting date", "report deadline", "next report"] },
        { k: "contact", l: "Contact", t: "text", s: ["contact", "contact person", "program officer", "point of contact"] },
        { k: "notes", l: "Notes", t: "long", s: ["notes", "comments", "requirements"] }
      ],
      list: ["funder", "program", "requested", "awarded", "status", "deadline"]
    },
    finances: {
      label: "Money In & Out", icon: "$", blurb: "Income and expenses, tied to grants when you want.",
      fields: [
        { k: "date", l: "Date", t: "date", req: 1, s: ["date", "transaction date", "posted"] },
        { k: "type", l: "Type", t: "select", o: ["Income", "Expense"], s: ["type", "income/expense", "direction", "kind"] },
        { k: "category", l: "Category", t: "select", o: ["Insurance", "Robot parts", "Tools & machining", "Food", "Travel & logistics", "Apparel", "Marketing", "Registration", "Books & supplies", "Grant income", "Donation", "Other"], s: ["category", "account", "class", "expense type"] },
        { k: "amount", l: "Amount ($)", t: "money", req: 1, s: ["amount", "total", "cost", "price", "debit", "credit", "value", "paid"] },
        { k: "party", l: "Vendor / source", t: "text", s: ["vendor", "payee", "source", "merchant", "from", "to", "supplier", "payer"] },
        { k: "grant", l: "Grant", t: "text", s: ["grant", "fund", "funding source", "restricted to"] },
        { k: "description", l: "Description", t: "long", s: ["description", "memo", "details", "note", "notes", "item"] }
      ],
      list: ["date", "type", "category", "amount", "party"]
    },
    community: {
      label: "Community Reach", icon: "C", blurb: "Counts of community members served or involved: families, readers, volunteers, book giveaways. Counts only, no personal details.",
      fields: [
        { k: "date", l: "Date", t: "date", req: 1, s: ["date", "day", "when"] },
        { k: "activity", l: "Event / activity", t: "text", req: 1, s: ["event", "activity", "program", "name", "title"] },
        { k: "kind", l: "What was counted", t: "select", o: ["Families served", "Community members", "Children reached", "Adult volunteers", "Books given", "Partner organizations", "Other"], s: ["kind", "type", "metric", "category", "counted"] },
        { k: "count", l: "Count", t: "number", req: 1, s: ["count", "number", "attendees", "total", "people", "served", "qty", "quantity"] },
        { k: "location", l: "Location", t: "text", s: ["location", "site", "venue", "where"] },
        { k: "zip", l: "ZIP", t: "text", s: ["zip", "zipcode", "postal"] },
        { k: "partner", l: "Partner", t: "text", s: ["partner", "organization", "org", "host"] },
        { k: "notes", l: "Notes", t: "long", s: ["notes", "comments", "details"] }
      ],
      list: ["date", "activity", "kind", "count", "location"]
    },
    receipts: {
      label: "Receipts & Reimbursements", icon: "$", blurb: "Receipts people paid for out of pocket, and whether they have been paid back.",
      fields: [
        { k: "date", l: "Purchase date", t: "date", req: 1, s: ["date", "purchase date", "receipt date"] },
        { k: "vendor", l: "Vendor", t: "text", req: 1, s: ["vendor", "store", "merchant", "payee", "shop"] },
        { k: "amount", l: "Amount ($)", t: "money", req: 1, s: ["amount", "total", "cost", "price", "paid"] },
        { k: "category", l: "Category", t: "select", o: ["Robot parts", "Tools & machining", "Food", "Travel & logistics", "Apparel", "Marketing", "Books & supplies", "Registration", "Other"], s: ["category", "type", "expense type"] },
        { k: "paid_by", l: "Paid by", t: "text", req: 1, s: ["paid by", "purchaser", "who", "requester", "name", "person"] },
        { k: "contact_email", l: "Their email", t: "text", s: ["email", "e-mail", "contact email"] },
        { k: "purpose", l: "What it was for", t: "long", s: ["purpose", "description", "memo", "reason", "for"] },
        { k: "status", l: "Status", t: "select", o: ["Needs review", "Submitted", "Approved", "Reimbursed", "Denied"], s: ["status", "state"] },
        { k: "reimbursed_on", l: "Paid back on", t: "date", s: ["reimbursed on", "paid on", "reimbursed date"] },
        { k: "method", l: "How paid back", t: "select", o: ["Zelle", "Check", "Cash", "Venmo", "Other"], s: ["method", "payment method", "paid via"] },
        { k: "emailed_on", l: "Request emailed", t: "text", s: ["emailed on", "sent"] }
      ],
      list: ["date", "vendor", "amount", "paid_by", "status"]
    },
    plays: {
      label: "Game Plays", icon: "P", blurb: "Every run of the Terawatts Runner game, by player and team.",
      fields: [
        { k: "when", l: "When", t: "text", s: ["when", "timestamp", "time", "date"] },
        { k: "name", l: "Player", t: "text", req: 1, s: ["player", "name", "who"] },
        { k: "team", l: "Team / school", t: "text", s: ["team", "team number", "school"] },
        { k: "score", l: "Score", t: "number", s: ["score", "points"] },
        { k: "gears", l: "Gears", t: "number", s: ["gears", "coins"] },
        { k: "distance", l: "Distance (m)", t: "number", s: ["distance", "meters"] },
        { k: "seconds", l: "Seconds", t: "number", s: ["seconds", "duration", "secs"] },
        { k: "device", l: "Device", t: "text", s: ["device", "platform"] }
      ],
      list: ["when", "name", "team", "score", "distance"]
    }
  };

  TW.TABLE_ORDER = ["students", "people", "attendance", "literacy", "events", "grants", "finances", "receipts", "community", "plays"];
})(typeof window !== "undefined" ? window : globalThis);
