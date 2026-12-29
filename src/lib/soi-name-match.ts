// Same-person name comparison, shared by Append Data and the upload column reader.

// Clusters of common American first-name nicknames/formal-name pairs, so
// "Jim" on the original contact and "James" on DataZapp's reply count as
// confirmed, not a mismatch - per Mike, "we need to know that's probably the
// same person." Not exhaustive (there's no complete list of every nickname
// in English) - add a row here any time a real one gets missed; each row is
// its own self-contained cluster, order doesn't matter.
const NICKNAME_CLUSTERS: string[][] = [
  ["james", "jim", "jimmy", "jamie"],
  ["michael", "mike", "mikey", "mick", "mickey", "micheal"],
  ["robert", "bob", "bobby", "rob", "robbie"],
  ["william", "bill", "billy", "will", "willy", "liam"],
  ["richard", "rick", "ricky", "rich", "dick"],
  ["charles", "charlie", "chuck", "chas", "chick"],
  ["thomas", "tom", "tommy"],
  ["christopher", "chris", "topher", "kit"],
  ["daniel", "dan", "danny"],
  ["matthew", "matt", "matty"],
  ["anthony", "tony"],
  ["joseph", "joe", "joey"],
  ["david", "dave", "davey", "davy"],
  ["edward", "ed", "eddie", "eddy", "ted", "teddy"],
  ["donald", "don", "donnie", "donny"],
  ["steven", "stephen", "steve", "stevie"],
  ["kenneth", "ken", "kenny"],
  ["jeffrey", "jeff", "geoff", "geoffrey"],
  ["timothy", "tim", "timmy"],
  ["ronald", "ron", "ronnie"],
  ["gerald", "gerry", "jerry"],
  ["lawrence", "larry"],
  ["patrick", "pat", "paddy", "patsy"],
  ["raymond", "ray"],
  ["gregory", "greg", "gregg"],
  ["alexander", "alex", "xander", "al"],
  ["nicholas", "nick", "nicky", "nico"],
  ["benjamin", "ben", "benny", "benji"],
  ["samuel", "sam", "sammy"],
  ["jonathan", "jon", "jonny"],
  ["john", "johnny", "jack", "jock"],
  ["jacob", "jake", "jakey"],
  ["henry", "hank"],
  ["frederick", "fred", "freddie", "freddy"],
  ["francis", "frank", "frankie"],
  ["walter", "walt", "wally"],
  ["albert", "al", "bert", "bertie"],
  ["arthur", "art", "artie"],
  ["eugene", "gene"],
  ["harold", "harry", "hal"],
  ["howard", "howie"],
  ["joshua", "josh"],
  ["nathaniel", "nathan", "nate"],
  ["zachary", "zach", "zack", "zak"],
  ["peter", "pete", "petey"],
  ["philip", "phillip", "phil"],
  ["vincent", "vince", "vinny"],
  ["martin", "marty"],
  ["douglas", "doug"],
  ["bradley", "brad"],
  ["russell", "russ"],
  ["victor", "vic"],
  ["leonard", "leo", "lenny"],
  ["theodore", "ted", "teddy", "theo"],
  ["dominic", "dom"],
  ["andrew", "andy", "drew"],
  ["marcus", "mark", "marc"],
  ["randall", "randal", "randy"],
  ["dwayne", "dwane", "duane"],
  ["elias", "eli"],
  ["ernest", "ernie", "erny"],
  ["elizabeth", "liz", "lizzie", "beth", "betty", "eliza", "liza", "betsy"],
  ["katherine", "katharine", "catherine", "kathryn", "kate", "katie", "kathy", "cathy", "kit", "kitty", "cat", "kat"],
  ["margaret", "maggie", "peggy", "meg", "margie", "marge", "margo"],
  ["patricia", "pat", "patty", "tricia", "trish"],
  ["jennifer", "jen", "jenny", "jenn"],
  ["barbara", "barb", "babs"],
  ["susan", "sue", "susie", "suzy", "suzanne"],
  ["deborah", "debra", "deb", "debbie"],
  ["sandra", "sandy"],
  ["cynthia", "cindy"],
  ["angela", "angie"],
  ["rebecca", "becky", "becca"],
  ["stephanie", "steph"],
  ["nicole", "nikki", "nicki"],
  ["christina", "christine", "christy", "tina", "christie"],
  ["jacqueline", "jackie", "jacky"],
  ["theresa", "teresa", "terry", "terri", "tess", "tessa"],
  ["frances", "fran", "francie"],
  ["kimberly", "kim", "kimmy"],
  ["sherry", "sheri", "sherri"],
  ["judith", "judy"],
  ["virginia", "ginny", "ginger"],
  ["diane", "diana", "di", "didi"],
  ["carol", "carole", "carrie"],
  ["janet", "jan", "jannie"],
  ["kathleen", "kathy", "kate", "katie"],
  ["michelle", "shelly", "shelley", "shell"],
  ["laura", "lori", "laurie"],
  ["amanda", "mandy"],
  ["melissa", "missy", "mel"],
  ["victoria", "vicky", "vicki", "vickie", "tori"],
  ["samantha", "sam", "sammy"],
  ["jessica", "jess", "jessie"],
  ["gabrielle", "gabby", "gabi"],
  ["isabella", "bella", "izzy"],
  ["olivia", "liv", "livvy"],
  ["natalie", "nat", "natty"],
  ["constance", "connie"],
  ["bonita", "bonnie"],
  ["dorothy", "dot", "dottie"],
  ["lillian", "lily", "lil"],
  ["rosalind", "roz", "rosie"],
  ["penelope", "penny"],
  ["josephine", "jo", "josie"],
  ["geraldine", "gerry", "jerry"],
  ["wilhelmina", "billie", "mina"],
];

const NICKNAME_LOOKUP: Map<string, number> = (() => {
  const map = new Map<string, number>();
  NICKNAME_CLUSTERS.forEach((cluster, idx) => {
    for (const name of cluster) map.set(name, idx);
  });
  return map;
})();

function normalizeNameToken(name: string): string {
  return name
    .toLowerCase()
    .trim()
    .replace(/[^a-z]/g, "");
}

// True if two first names are plausibly the same person - exactly, or via a
// known nickname/formal-name pair above. Blank on either side never counts
// as a match - there's nothing real to compare.
export function firstNamesEquivalent(a: string, b: string): boolean {
  const na = normalizeNameToken(a);
  const nb = normalizeNameToken(b);
  if (!na || !nb) return false;
  if (na === nb) return true;
  const ca = NICKNAME_LOOKUP.get(na);
  const cb = NICKNAME_LOOKUP.get(nb);
  return ca !== undefined && ca === cb;
}

export function sameLastName(a: string, b: string): boolean {
  const na = normalizeNameToken(a);
  const nb = normalizeNameToken(b);
  return !!na && !!nb && na === nb;
}
