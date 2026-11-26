// Name and college lists for generated prospects (specs/06-scouting-and-draft.md section 2f).
// Plain data, not tunable numbers. Colleges are real schools; names are common first and last names.

export const FIRST_NAMES: readonly string[] = [
  "Aaron", "Adrian", "Aidan", "Alex", "Andre", "Anthony", "Antonio", "Austin", "Bennett", "Blake",
  "Brandon", "Brian", "Brock", "Caleb", "Cameron", "Carlos", "Carter", "Chase", "Chris", "Cole",
  "Colton", "Connor", "Cooper", "Corey", "Dakota", "Damon", "Daniel", "Dante", "Darius", "David",
  "Deandre", "Derek", "Devin", "Devon", "Dominic", "Drew", "Dylan", "Elijah", "Eric", "Ethan",
  "Evan", "Gabriel", "Garrett", "Grant", "Hunter", "Isaac", "Isaiah", "Jace", "Jackson", "Jacob",
  "Jalen", "Jamal", "James", "Jaylen", "Jaxon", "Jeremiah", "Jordan", "Joseph", "Josh", "Julian",
  "Justin", "Kade", "Keenan", "Kendall", "Kevin", "Kyle", "Lamar", "Landon", "Levi", "Logan",
  "Lucas", "Luke", "Malik", "Marcus", "Mario", "Mason", "Matt", "Micah", "Michael", "Miles",
  "Nate", "Nathan", "Nick", "Noah", "Owen", "Parker", "Quentin", "Reggie", "Ryan", "Sam",
  "Shane", "Spencer", "Terrell", "Trent", "Trevor", "Tristan", "Ty", "Tyler", "Wyatt", "Xavier",
];

export const LAST_NAMES: readonly string[] = [
  "Adams", "Allen", "Anderson", "Bailey", "Baker", "Banks", "Barnes", "Bell", "Bennett", "Brooks",
  "Brown", "Bryant", "Butler", "Campbell", "Carter", "Clark", "Coleman", "Collins", "Cook", "Cooper",
  "Cox", "Davis", "Dixon", "Edwards", "Ellis", "Evans", "Fisher", "Fleming", "Ford", "Foster",
  "Freeman", "Gaines", "Garcia", "Gibson", "Graham", "Grant", "Gray", "Green", "Griffin", "Hall",
  "Harris", "Hayes", "Henderson", "Hill", "Holmes", "Howard", "Hughes", "Jackson", "James", "Jenkins",
  "Johnson", "Jones", "Jordan", "Kelly", "King", "Lewis", "Long", "Marshall", "Martin", "Mason",
  "Matthews", "McCoy", "Miller", "Mitchell", "Moore", "Morgan", "Morris", "Murphy", "Nelson", "Owens",
  "Parker", "Patterson", "Perry", "Peterson", "Phillips", "Porter", "Powell", "Price", "Reed", "Reynolds",
  "Richardson", "Roberts", "Robinson", "Rogers", "Ross", "Russell", "Sanders", "Scott", "Simmons", "Smith",
  "Spencer", "Stewart", "Sullivan", "Taylor", "Thomas", "Thompson", "Tucker", "Turner", "Walker", "Ward",
  "Washington", "Watson", "Webb", "West", "White", "Williams", "Wilson", "Wright", "Young",
];

export const COLLEGES: readonly string[] = [
  "Alabama", "Arizona", "Arizona State", "Arkansas", "Auburn", "Baylor", "Boise State", "Boston College",
  "BYU", "California", "Central Florida", "Cincinnati", "Clemson", "Colorado", "Duke", "Florida",
  "Florida State", "Fresno State", "Georgia", "Georgia Tech", "Houston", "Illinois", "Indiana", "Iowa",
  "Iowa State", "Kansas", "Kansas State", "Kentucky", "Louisville", "LSU", "Maryland", "Memphis",
  "Miami", "Michigan", "Michigan State", "Minnesota", "Mississippi State", "Missouri", "NC State", "Nebraska",
  "North Carolina", "North Dakota State", "Northwestern", "Notre Dame", "Ohio State", "Oklahoma", "Oklahoma State", "Ole Miss",
  "Oregon", "Oregon State", "Penn State", "Pittsburgh", "Purdue", "Rutgers", "San Diego State", "SMU",
  "South Carolina", "Stanford", "Syracuse", "TCU", "Tennessee", "Texas", "Texas A&M", "Texas Tech",
  "Toledo", "Tulane", "UCLA", "USC", "Utah", "Vanderbilt", "Virginia", "Virginia Tech",
  "Wake Forest", "Washington", "Washington State", "West Virginia", "Western Michigan", "Wisconsin", "Wyoming", "Appalachian State",
];

/**
 * Scouting regions (playtest 2 item 4): every college belongs to one. Plain data. 80 colleges in five
 * regions of 13-18, so prospects (drawn evenly from the list) spread about evenly.
 */
export const SCOUT_REGION_NAMES = { NORTHEAST: "Northeast", SOUTHEAST: "Southeast", MIDWEST: "Midwest", SOUTHWEST: "Southwest", WEST: "West" } as const;
export type ScoutRegion = keyof typeof SCOUT_REGION_NAMES;
export const COLLEGE_REGIONS: Readonly<Record<ScoutRegion, readonly string[]>> = {
  NORTHEAST: [
    "Boston College", "Maryland", "Penn State", "Pittsburgh", "Rutgers", "Syracuse", "West Virginia", "Virginia", "Virginia Tech", "Duke",
    "North Carolina", "NC State", "Wake Forest", "Appalachian State", "Louisville", "Kentucky",
  ],
  SOUTHEAST: [
    "Alabama", "Auburn", "Central Florida", "Clemson", "Florida", "Florida State", "Georgia", "Georgia Tech", "Miami", "Mississippi State",
    "Ole Miss", "South Carolina", "Tennessee", "Vanderbilt", "Memphis", "Tulane",
  ],
  MIDWEST: [
    "Cincinnati", "Illinois", "Indiana", "Iowa", "Iowa State", "Michigan", "Michigan State", "Minnesota", "Missouri", "Nebraska",
    "North Dakota State", "Northwestern", "Notre Dame", "Ohio State", "Purdue", "Toledo", "Western Michigan", "Wisconsin",
  ],
  SOUTHWEST: ["Arkansas", "Baylor", "Houston", "Kansas", "Kansas State", "LSU", "Oklahoma", "Oklahoma State", "SMU", "TCU", "Texas", "Texas A&M", "Texas Tech"],
  WEST: [
    "Arizona", "Arizona State", "Boise State", "BYU", "California", "Colorado", "Fresno State", "Oregon", "Oregon State", "San Diego State",
    "Stanford", "UCLA", "USC", "Utah", "Washington", "Washington State", "Wyoming",
  ],
};
