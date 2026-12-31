/**
 * Command line tool: the matcher (docs/COMMAND-LINE-PLAN.md section 6).
 * It says whether a typed line answers a command and, when it does not, what kind of miss it is.
 * No page code: no DOM, no fetch, no import. The page, the content check, and the content
 * check's case table (tools/command-cases.json) call it, so all of them read a line the same way.
 *
 * Plain code an old phone can load: no optional chaining, no nullish operator, and no
 * lookbehind or named group in a regular expression. A typed word is never used as a key of a
 * plain object ("constructor" and "__proto__" are rows of the case table): keys go through own().
 *
 * Only a website chat edits this file, with a test row for every rule, and a Windows rule only
 * after the line was run on a Windows PC. Every change is run through the content check on
 * port 8081 and on port 8091, pushed alone, and its GitHub run is watched.
 *
 * matchSpec takes these steps in this order:
 *   1 clean    zero-width characters go; tabs and odd spaces become spaces; curly quotes become
 *              straight; hyphen look-alikes, an en dash, and a minus sign become one hyphen; an
 *              em dash becomes two; trim; squeeze spaces; drop a pasted copy of the prompt.
 *   2 never    an empty line; help, the question mark, or a command's own help (Help); cls on
 *              Windows and clear on Linux (Clear screen); exit. A help line for a word that is no
 *              command of the system reads Not recognized. A help line the command stores
 *              (whoami /?) is its answer.
 *   3 read     the line the way its system does (readLine). On Linux, a command with a row in
 *              LINUX_ROWS is read the way the tool reads its options, so they may sit anywhere. A
 *              line with a pipe is read one command at a time, each as it is read alone (pipeParts).
 *   4 compare  stored lines are read the same way; equal keys mean accepted; the first group wins.
 *   5 free     Not counted: an alsoWorks line; a line that does the job and adds something the task
 *              did not ask (freeForm); or on a router or switch a short form of each word.
 *   6 name     a given address, host name, subnet, interface, login, path, drive, share, or user
 *              name typed wrong or left off; an extra period; a switch one letter off (Windows); another system's command; the right
 *              command with wrong details; a command the tool asks elsewhere; a real command with
 *              no item; anything else.
 */

/** tools/command-cases.json carries the same number. Change the two together. */
export const MATCHER_VERSION = 7;

export const SYSTEMS = ['windows', 'linux', 'router', 'switch'];

const PROMPTS = { 'windows': 'C:\\>', 'linux': '$', 'router': 'Router#', 'switch': 'Switch#' };
const SYSTEM_NAMES = { 'windows': 'Windows', 'linux': 'Linux', 'router': 'Router', 'switch': 'Switch' };

/**
 * The one table of words, by result code: the kind of verdict, the label, whether the result
 * counts a try, and whether the typed line stays in the field. The page and the content check
 * print labels through wordsFor(). No other file holds a label.
 */
export const VERDICTS = freezeAll({
  'accepted':        { verdict: 'accepted', label: 'Accepted', counts: false, keepLine: false },
  'wrong-command':   { verdict: 'miss', label: 'Wrong command', counts: true, keepLine: false },
  'wrong-details':   { verdict: 'miss', label: 'Right command, wrong details', counts: true, keepLine: true },
  'wrong-address':   { verdict: 'slip', label: 'Wrong address', counts: false, keepLine: true },
  'wrong-name':      { verdict: 'slip', label: 'Wrong host name', counts: false, keepLine: true },
  'wrong-user':      { verdict: 'slip', label: 'Wrong user name', counts: false, keepLine: true },
  'address-missing': { verdict: 'slip', label: 'Address missing', counts: false, keepLine: true },
  'name-missing':    { verdict: 'slip', label: 'Host name missing', counts: false, keepLine: true },
  'user-missing':    { verdict: 'slip', label: 'User name missing', counts: false, keepLine: true },
  'wrong-path':      { verdict: 'slip', label: 'Wrong path', counts: false, keepLine: true },
  'path-missing':    { verdict: 'slip', label: 'Path missing', counts: false, keepLine: true },
  'wrong-drive':     { verdict: 'slip', label: 'Wrong drive', counts: false, keepLine: true },
  'drive-missing':   { verdict: 'slip', label: 'Drive missing', counts: false, keepLine: true },
  'extra-period':    { verdict: 'slip', label: 'Extra period', counts: false, keepLine: true },
  'switch-typo':     { verdict: 'slip', label: 'Misspelled switch', counts: false, keepLine: true },
  'not-counted':     { verdict: 'slip', label: 'Not counted', counts: false, keepLine: true },
  'not-in-tool':     { verdict: 'slip', label: 'Not in this tool', counts: false, keepLine: true },
  'not-recognized':  { verdict: 'slip', label: 'Not recognized', counts: false, keepLine: true },
  'help-list':       { verdict: 'ignored', label: 'Help', counts: false, keepLine: false },
  'help-command':    { verdict: 'ignored', label: 'Help', counts: false, keepLine: false },
  'clear-screen':    { verdict: 'ignored', label: 'Clear screen', counts: false, keepLine: false },
  'ignored-word':    { verdict: 'ignored', label: 'Not in this tool', counts: false, keepLine: false },
  'empty':           { verdict: 'ignored', label: '', counts: false, keepLine: false },
});

function freezeAll(table) {
  for (const code of Object.keys(table)) Object.freeze(table[code]);
  return Object.freeze(table);
}

// Lines that never count (step 2): the words that list the commands, the words that make a line
// ask for a command's own help, the word that clears the box on each system, and the rest.
const LIST_WORDS = ['help', '?', '/?'];
const HELP_LAST_WORDS = ['?', '/?', '-?', '--help'];
const HELP_FIRST_WORDS = ['help', 'man'];
const CLEAR_WORDS = { 'windows': 'cls', 'linux': 'clear' };
const IGNORED_WORDS = ['exit'];

// A command that belongs to another system: Wrong command, with a tag. Checked against the
// reading: 4.4.1 ipconfig (Windows), 4.4.2 ifconfig and ip (Linux), 5.1.8 tracert (Windows) and
// traceroute (Linux and router operating systems), 5.1.7 and 5.6.2 show (router, switch).
const RUNS_ON = {
  'ipconfig': ['windows'], 'tracert': ['windows'],
  'ifconfig': ['linux'], 'ip': ['linux'],
  'traceroute': ['linux', 'router'],
  'show': ['router', 'switch'],
};

// Real command names by system: a real command with no item reads Not in this tool. The
// Windows names were found on a Windows PC with "where"; cmd's own commands and the other
// systems are general knowledge, and so is telnet, a Windows feature that is off by default.
const KNOWN = {
  'windows': ['ipconfig', 'ping', 'tracert', 'pathping', 'arp', 'netstat', 'route', 'nslookup', 'getmac', 'hostname',
    'nbtstat', 'netsh', 'net', 'ftp', 'ssh', 'curl', 'whoami', 'systeminfo', 'tasklist', 'gpupdate', 'gpresult',
    'winver', 'sfc', 'chkdsk', 'robocopy', 'nltest', 'dir', 'cd', 'echo', 'type', 'ver', 'cls',
    'md', 'rmdir', 'copy', 'xcopy', 'move', 'del', 'ren', 'format', 'diskpart', 'net use', 'net user', 'shutdown', 'taskkill', 'tree',
    'telnet', 'tftp', 'sftp', 'scp', 'attrib', 'icacls', 'dism', 'bcdedit', 'schtasks', 'reg', 'regedit', 'msconfig', 'msinfo32',
    'mstsc', 'powershell', 'logoff', 'cipher', 'defrag'],
  'linux': ['ip', 'ifconfig', 'ping', 'traceroute', 'tracepath', 'mtr', 'dig', 'nslookup', 'host', 'hostname', 'netstat',
    'ss', 'arp', 'route', 'tcpdump', 'nmap', 'curl', 'wget', 'ssh', 'ls', 'cd', 'pwd', 'cat', 'grep', 'man', 'clear',
    'mv', 'cp', 'rm', 'mkdir', 'rmdir', 'touch', 'chmod', 'chown', 'find', 'fsck', 'mount', 'umount', 'su', 'sudo', 'apt', 'apt-get',
    'dnf', 'yum', 'top', 'ps', 'kill', 'du', 'df', 'nano', 'vi', 'vim',
    'telnet', 'ftp', 'tftp', 'sftp', 'scp', 'rsh', 'rlogin', 'whoami', 'passwd', 'useradd', 'usermod', 'systemctl', 'journalctl',
    'less', 'head', 'tail', 'echo', 'uname', 'fdisk', 'lsblk', 'iptables', 'shutdown', 'reboot'],
  'router': ['show', 'ping', 'traceroute', 'enable', 'disable', 'configure', 'copy', 'reload', 'telnet', 'ssh', 'debug', 'terminal', 'write', 'clear'],
  'switch': ['show', 'ping', 'traceroute', 'enable', 'disable', 'configure', 'copy', 'reload', 'telnet', 'ssh', 'debug', 'terminal', 'write', 'clear'],
};

// Two names of one Windows command, read as one.
const WINDOWS_ALIAS = { 'mkdir': 'md', 'rd': 'rmdir', 'chdir': 'cd' };

// Windows ping switches that take a value (from ping /? on a Windows PC). Case matters: -S and -s differ.
const PING_VALUE_SWITCHES = ['n', 'l', 'i', 'v', 'r', 's', 'j', 'k', 'w', 'S', 'c'];

// Device words that may be shortened, with the fewest letters taken. Cisco's own guide gives
// "sh ver" and says "s" is not enough. Its Catalyst 6500 guide shortens configure terminal to
// "config t", so config and longer read as configure (matcher 5), and the word after it may be any
// beginning of terminal. Every other word is typed in full to be accepted.
const DEVICE_SHORT = [['show', 2]];
const CONFIGURE_MIN = 6;

// A short form of a device line (the Not counted rule): its first word has at least two letters.
// One letter is enough for a word after it (matcher 5).
const SHORT_WORD_MIN = 2;

// Never given, even when the task prints them: there the address is the answer.
const NEVER_GIVEN = ['127.0.0.1', 'localhost'];

// The switches each Windows command has, as its row reads them, so that a real switch is never
// taken for a misspelled one (the Misspelled switch slip, Mr. Flauto's word of 2026-11-20).
// ipconfig, arp, ping, tracert, and netstat are from their /? on this PC; nslookup's options and
// query types are from its documentation. A command with no list never gets the slip.
const WINDOWS_SWITCHES = {
  'ipconfig': ['all', 'allcompartments', 'release', 'release6', 'renew', 'renew6', 'flushdns', 'registerdns', 'displaydns',
    'showclassid', 'setclassid', 'showclassid6', 'setclassid6'],
  'arp': ['a', 'g', 'v', 'n', 'd', 's'],                                   // read in lower case: -N is n
  'ping': ['t', 'a', 'n', 'l', 'f', 'i', 'v', 'r', 's', 'j', 'k', 'w', 'R', 'S', 'c', 'p', '4', '6'],
  'tracert': ['d', 'h', 'j', 'w', 'R', 'S', '4', '6'],
  'netstat': ['a', 'b', 'c', 'd', 'e', 'f', 'i', 'n', 'o', 'p', 'q', 'r', 's', 't', 'x', 'y'],   // the letters of one set
  'nslookup': ['all', 'class', 'd2', 'nod2', 'debug', 'nodebug', 'defname', 'nodefname', 'domain', 'ignore', 'noignore',
    'ixfrver', 'msxfr', 'nomsxfr', 'port', 'recurse', 'norecurse', 'retry', 'root', 'search', 'nosearch', 'srchlist',
    'timeout', 'type', 'vc', 'novc'],                                       // querytype and its short forms read as type
  // Matcher 6: from each command's own help on this PC; sfc's from Microsoft's documentation.
  'pathping': ['g', 'h', 'i', 'n', 'p', 'q', 'w', '4', '6'],
  'cd': ['d'], 'md': [], 'rmdir': ['s', 'q'], 'diskpart': ['s'],
  'dir': ['a', 'b', 'c', 'd', 'l', 'n', 'o', 'p', 'q', 'r', 's', 't', 'w', 'x', '4'],   // the first letter: /o:s is o
  'copy': ['d', 'v', 'n', 'y', '-y', 'z', 'l', 'a', 'b'],
  'xcopy': ['a', 'm', 'd', 'exclude', 'p', 's', 'e', 'v', 'w', 'c', 'i', 'q', 'f', 'l', 'g', 'h', 'r', 't', 'u', 'k', 'n', 'o',
    'x', 'y', '-y', 'z', 'b', 'j', 'compress'],
  'robocopy': ['s', 'e', 'lev', 'z', 'b', 'zb', 'j', 'efsraw', 'copy', 'sec', 'copyall', 'nocopy', 'secfix', 'timfix', 'purge',
    'mir', 'mov', 'move', 'create', 'fat', 'mon', 'mot', 'rh', 'pf', 'ipg', 'sj', 'sl', 'dcopy', 'mt', 'a', 'm', 'ia', 'xa', 'xf',
    'xd', 'xc', 'xn', 'xo', 'xx', 'xl', 'is', 'it', 'im', 'max', 'min', 'maxage', 'minage', 'xj', 'xjd', 'xjf', 'r', 'w', 'reg',
    'tbd', 'l', 'x', 'v', 'ts', 'fp', 'bytes', 'ns', 'nc', 'nfl', 'ndl', 'np', 'eta', 'log', 'tee', 'njh', 'njs', 'unicode', 'job'],
  'chkdsk': ['f', 'v', 'r', 'x', 'i', 'c', 'l', 'b', 'scan', 'forceofflinefix', 'perf', 'spotfix', 'sdcleanup',
    'offlinescanandfix', 'freeorphanedchains', 'markclean'],
  'format': ['fs', 'v', 'q', 'l', 'a', 'c', 'i', 'x', 'r', 'd', 's', 'p', 'y', 'f', 't', 'n', 'txf', 'dax', 'logsize'],
  'net use': ['delete', 'persistent', 'user', 'home', 'smartcard', 'savecred', 'global', 'y'],
  'net user': ['add', 'delete', 'domain', 'active', 'comment', 'countrycode', 'expires', 'fullname', 'homedir', 'passwordchg',
    'passwordreq', 'logonpasswordchg', 'profilepath', 'scriptpath', 'times', 'usercomment', 'workstations', 'random'],
  'whoami': ['upn', 'fqdn', 'logonid', 'user', 'groups', 'claims', 'priv', 'all', 'fo', 'nh'],
  'gpupdate': ['target', 'force', 'wait', 'logoff', 'boot', 'sync'],
  'gpresult': ['s', 'u', 'p', 'scope', 'user', 'r', 'v', 'z', 'x', 'h', 'f'],
  'sfc': ['scannow', 'verifyonly', 'scanfile', 'verifyfile', 'offbootdir', 'offwindir', 'offlogfile'],
  'shutdown': ['i', 'l', 's', 'sg', 'r', 'g', 'a', 'p', 'h', 'hybrid', 'soft', 'fw', 'e', 'o', 'f', 'm', 't', 'd', 'c'],
};
const NSLOOKUP_TYPES = ['a', 'aaaa', 'a+aaaa', 'any', 'cname', 'gid', 'hinfo', 'mb', 'mg', 'minfo', 'mr', 'mx', 'ns', 'ptr',
  'soa', 'srv', 'txt', 'uid', 'uinfo', 'wks'];

// Linux nmap and tcpdump (matcher 4), from each tool's own documentation and source. Both read
// their options with getopt (nmap.cc calls getopt_long_only, tcpdump.c getopt_long), which takes an
// option wherever it sits on the line, takes a value joined to its option or as the next word, and
// ends the options at -- (getopt(3)). No Linux line can be run here.
// The letters nmap.cc reads one by one after -s, each a scan type, so -sSU is -sS -sU.
const NMAP_SCAN_LETTERS = 'PnABCFLMNORSTUVWXYZ';
// nmap's options that take a value: the letters with a colon in nmap.cc's option string, and the
// names the reference guide's options summary prints with a value after them.
const NMAP_VALUE_LETTERS = 'bDegiMmopST';
const NMAP_VALUE_ONE_HYPHEN = ['iL', 'iR', 'sI', 'oN', 'oX', 'oS', 'oG', 'oA'];
const NMAP_VALUE_LONG = ['exclude', 'excludefile', 'dns-servers', 'scanflags', 'exclude-ports', 'top-ports', 'port-ratio',
  'version-intensity', 'script', 'script-args', 'script-args-file', 'script-help', 'min-hostgroup', 'max-hostgroup',
  'min-parallelism', 'max-parallelism', 'min-rtt-timeout', 'max-rtt-timeout', 'initial-rtt-timeout', 'max-retries',
  'host-timeout', 'scan-delay', 'max-scan-delay', 'min-rate', 'max-rate', 'mtu', 'source-port', 'proxies', 'data',
  'data-string', 'data-length', 'ip-options', 'ttl', 'spoof-mac', 'resume', 'stylesheet', 'datadir'];
// tcpdump's options that take a value: the letters with a colon in tcpdump.c's SHORTOPTS.
const TCPDUMP_VALUE_LETTERS = 'BcCEFGijmMQrsTVwWyzZ';
// The tools whose -h, as the last word, prints their own help (nmap's options summary, tcpdump(1)).
// On other commands -h is a switch (tracert -h 5) or nothing, so it is no help word there.
const H_HELP_TOOLS = ['nmap', 'tcpdump'];
// A subnet in CIDR form: a target of an nmap or tcpdump line.
const SUBNET = /^\d{1,3}(\.\d{1,3}){3}\/\d{1,2}$/;

// Linux ping, traceroute, and ssh (matcher 5): the options that take a value, from ping(8) (iputils),
// traceroute(8), and the option string of OpenSSH's ssh.c.
const PING_VALUE_LETTERS = 'cFiIlmMNpQsStTwWe';
const TRACEROUTE_VALUE_LETTERS = 'fgimNptlwqszMOP';
const TRACEROUTE_LONG = { '--icmp': '-I', '--tcp': '-T' };
const SSH_VALUE_LETTERS = 'bceilmopBDEFIJLOPQRSwW';
const DIG_VALUE_LETTERS = 'bcfkmpqtxy';
// Linux netstat's long options and their letters, from netstat(8).
const NETSTAT_LONG = { '--tcp': 't', '--udp': 'u', '--all': 'a', '--listening': 'l', '--continuous': 'c', '--inet': '4', '--inet6': '6',
  '--numeric': 'n', '--route': 'r', '--statistics': 's', '--interfaces': 'i', '--program': 'p', '--groups': 'g', '--extend': 'e',
  '--timers': 'o', '--wide': 'W', '--verbose': 'v', '--raw': 'w' };
// The record types dig reads (dig(1)), and the words after ip in the order ip.c looks them up: the
// first one that starts with the typed word wins, so n is neighbor, l is link, and r is route.
const DIG_TYPES = ['A', 'AAAA', 'ANY', 'AXFR', 'CAA', 'CNAME', 'DNSKEY', 'DS', 'HINFO', 'MX', 'NAPTR', 'NS', 'PTR', 'RRSIG', 'SOA', 'SPF', 'SRV', 'TXT'];
const IP_OBJECTS = ['address', 'addrlabel', 'maddress', 'route', 'rule', 'neighbor', 'neighbour', 'ntable', 'ntbl', 'link'];
// tracert's switches that take a value (tracert /? on this PC).
const TRACERT_VALUE_SWITCHES = ['h', 'j', 'w', 'S'];
const PATHPING_VALUE_SWITCHES = ['g', 'h', 'i', 'p', 'q', 'w'];   // pathping /? on this PC

// The Windows commands of matcher 6, read by pathToolReading. dash: a hyphen marks a switch too (run on
// this PC for whoami and robocopy, and it was refused for dir, xcopy; the others from documentation).
// split: switches may stand against each other (dir /b/os, run). colon: a colon after the first letter adds
// nothing (/o:s is /os, run). values: the switches that take the next word, and its kind. operands: the
// kind of each word that is no switch; look tells a drive, a share, and a path apart, and the last kind
// is used again. holds: a switch that includes another, so the other adds nothing (each /?).
const WINDOWS_TOOLS = {
  'dir': { split: true, colon: true, operands: ['look'] },
  'md': { split: true, operands: ['look'] },
  'rmdir': { split: true, operands: ['look'] },
  'copy': { split: true, operands: ['look'] },
  'xcopy': { split: true, operands: ['look'], holds: { 'e': ['s'] } },
  'robocopy': { dash: true, operands: ['look'], holds: { 'e': ['s'], 'mir': ['e', 's', 'purge'] } },
  'chkdsk': { split: true, operands: ['look'], holds: { 'r': ['f'], 'x': ['f'], 'b': ['r', 'f'] } },
  'format': { split: true, operands: ['look'] },
  'diskpart': { values: { 's': 'look' }, operands: ['look'] },
  'net use': { operands: ['look', 'look', 'word'], long: ['delete', 'persistent'], least: 1 },
  'net user': { operands: ['user', 'word'], long: ['delete'] },
  'whoami': { dash: true, values: { 'fo': 'word' }, operands: ['word'] },
  'gpupdate': { dash: true, operands: ['word'] },
  'gpresult': { dash: true, values: { 's': 'host', 'u': 'user', 'p': 'word', 'scope': 'word', 'user': 'user', 'x': 'look', 'h': 'look' }, operands: ['word'] },
  'sfc': { operands: ['word'] },
  'shutdown': { dash: true, values: { 't': 'word', 'm': 'host', 'c': 'word', 'd': 'word' }, operands: ['word'] },
};

// The Linux commands of matcher 6, read by linuxToolReading, from each command's manual page. values: the
// letters that take a value, kinds: the kind of a value the task may give, and long: the long options with the letter each one is. operands: the
// kind of each word that is no option; the last kind is used again. same: two letters of one meaning.
const RECURSIVE = { '--recursive': 'R', '--verbose': 'v', '--changes': 'c' };
const YES = { '--yes': 'y', '--assume-yes': 'y', '--assumeyes': 'y' };
const GREP = { values: 'ABCefm', long: { '--ignore-case': 'i', '--recursive': 'r', '--line-number': 'n', '--invert-match': 'v', '--count': 'c',
  '--files-with-matches': 'l', '--word-regexp': 'w', '--extended-regexp': 'E' }, operands: ['word', 'path'] };
const LINUX_TOOLS = {
  'ls': { values: 'ITw', long: { '--all': 'a', '--almost-all': 'A', '--human-readable': 'h', '--recursive': 'R', '--reverse': 'r', '--inode': 'i' }, operands: ['path'] },
  'cd': { values: '', operands: ['path'] },
  'mv': { values: 'tS', long: { '--force': 'f', '--interactive': 'i', '--no-clobber': 'n', '--verbose': 'v', '--target-directory': 't' }, operands: ['path'] },
  'cp': { values: 'tS', long: { '--recursive': 'r', '--archive': 'a', '--force': 'f', '--interactive': 'i', '--verbose': 'v' }, same: { 'R': 'r' }, operands: ['path'] },
  'rm': { values: '', long: { '--recursive': 'r', '--force': 'f', '--dir': 'd', '--verbose': 'v' }, same: { 'R': 'r' }, operands: ['path'] },
  'mkdir': { values: 'm', long: { '--parents': 'p', '--verbose': 'v' }, operands: ['path'] },
  'rmdir': { values: '', long: { '--parents': 'p', '--verbose': 'v' }, operands: ['path'] },
  'chmod': { values: '', long: RECURSIVE, operands: ['mode', 'path'] },
  'chown': { values: '', long: RECURSIVE, operands: ['user', 'path'] },
  'grep': GREP, 'egrep': GREP, 'fgrep': GREP,
  'fsck': { values: 't', operands: ['path'] },
  'mount': { values: 'toLU', long: { '--all': 'a', '--types': 't', '--options': 'o', '--read-only': 'r' }, operands: ['path'] },
  'umount': { values: 't', operands: ['path'] },
  'su': { values: 'csgG', long: { '--login': 'l', '--command': 'c', '--preserve-environment': 'p' }, operands: ['user', 'word'] },
  'apt': { values: 'cot', long: YES, operands: ['word'] },
  'apt-get': { values: 'cot', long: YES, operands: ['word'] },
  'dnf': { values: 'cx', long: YES, operands: ['word'] },
  'curl': { values: 'oXHduAbceFKmTrwxCE', long: { '--output': 'o', '--remote-name': 'O', '--silent': 's', '--location': 'L', '--head': 'I',
    '--user': 'u', '--insecure': 'k', '--data': 'd', '--request': 'X', '--header': 'H', '--verbose': 'v' }, kinds: { 'o': 'path' }, operands: ['url'] },
  'man': { values: 'CMPS', long: { '--apropos': 'k', '--whatis': 'f' }, operands: ['word'] },
  'cat': { values: '', long: { '--number': 'n', '--show-all': 'A' }, operands: ['path'] },
  'top': { values: 'dnpuU', kinds: { 'u': 'user', 'U': 'user' }, operands: ['word'] },
  'du': { values: 'dBt', long: { '--all': 'a', '--human-readable': 'h', '--summarize': 's', '--total': 'c', '--max-depth': 'd' }, operands: ['path'] },
  'df': { values: 'Btx', long: { '--all': 'a', '--human-readable': 'h', '--inodes': 'i', '--print-type': 'T' }, operands: ['path'] },
  'nano': { values: 'orsTY', long: { '--linenumbers': 'l' }, operands: ['path'] },
};
// systemctl's options that take the next word as their value (systemctl(1)).
const SYSTEMCTL_VALUE_OPTION = /^-[HMnopPst]$/;
// The Windows commands whose line is read one command at a time when it has a pipe (matcher 7): the ones run
// with a pipe on this PC, with findstr, find, and more after it. Any other line with a pipe is compared as typed.
const WINDOWS_PIPED = ['ipconfig', 'netstat'];

// The kinds of values matcher 6 reads, beside the address and host name kinds of targetOf.
const NEW_KINDS = ['path', 'drive', 'share', 'user', 'url', 'host'];

// Switches that only add something the task did not ask, or say the default, as each row reads
// them: a line that is an accepted line but for these is Not counted (matcher 5, freeForm). In matcher 6:
// what asks first or hides the asking (/y, /q, -y, rm -f), what only prints more (-v), and a default. The
// defaults: tracert 30 hops and 4000 ms (Microsoft's tracert page), traceroute 30 hops and 3
// probes (traceroute(8)), ping 1 second and 56 bytes (ping(8)), tcpdump -s 0 (tcpdump(1)), and ssh
// port 22. -4 is free only when the target is an IPv4 address.
const FREE_SWITCHES = {
  'windows': {
    'tracert': ['-h 30', '-w 4000', '-4'],
    'pathping': ['-n', '-h 30', '-p 250', '-q 100', '-w 3000', '-4'],
    'cd': ['-d'],                                                          // changes the drive too when it must
    'dir': ['-p', '-n'],
    'rmdir': ['-q'],
    'copy': ['-y', '-v'],
    'xcopy': ['-i', '-y', '-v', '-q', '-f'],
    'robocopy': ['-v', '-np'],
    'chkdsk': ['-v'],
    'format': ['-y'],
    'net use': ['-y'],
    'whoami': ['-fo table'],
    'shutdown': ['-t 30'],
  },
  'linux': {
    'ping': ['-n', '-q', '-4', '-i 1', '-s 56'],
    'traceroute': ['-n', '-4', '-m 30', '-q 3'],
    'tcpdump': ['-n', '-s 0'],
    'ssh': ['-q', '-4', '-p 22'],
    'dig': ['-4'],
    'cp': ['-f', '-v'], 'mv': ['-f', '-v'], 'rm': ['-f', '-v'], 'mkdir': ['-p', '-v'], 'chmod': ['-v'], 'chown': ['-v'],
    'apt': ['-y'], 'apt-get': ['-y'], 'dnf': ['-y'],
    'find': ['-print'],
  },
};

/* ---------- small helpers ---------- */

function own(obj, key) { return Object.prototype.hasOwnProperty.call(obj, key); }
function isPrefix(part, whole) { return part.length > 0 && part.length <= whole.length && whole.substring(0, part.length) === part; }
function knownOn(system, name) { return own(KNOWN, system) && KNOWN[system].indexOf(name) >= 0; }

/** The prompt the box shows: C:\> on Windows, $ on Linux, Router# and Switch# on devices. */
export function promptFor(system) {
  return own(PROMPTS, system) ? PROMPTS[system] : '';
}

/** The system's name for the box's title strip and for a tag: Windows, Linux, Router, or Switch. */
export function systemName(system) {
  return own(SYSTEM_NAMES, system) ? SYSTEM_NAMES[system] : '';
}

/* ---------- step 1: clean ---------- */

/** Step 1. Returns the cleaned text. Nothing else is repaired. */
export function cleanLine(raw, system) {
  let s = String(raw === undefined || raw === null ? '' : raw);
  s = s.replace(/[\u200B-\u200D\uFEFF]/g, '');                                    // zero-width characters
  s = s.replace(/[\t\r\n\u00A0\u1680\u2000-\u200A\u202F\u205F\u3000]/g, ' ');     // odd spaces
  s = s.replace(/[\u2018\u2019\u201B]/g, "'").replace(/[\u201C\u201D\u201F]/g, '"'); // curly quotes
  s = s.replace(/[\u2010-\u2013\u2212]/g, '-');                                   // hyphen look-alikes, en dash, minus sign
  s = s.replace(/[\u2014\u2015]/g, '--');                                         // an em dash is two hyphens
  s = s.replace(/ +/g, ' ').replace(/^ +| +$/g, '');
  const prompt = promptFor(system);
  if (prompt && s.substring(0, prompt.length).toLowerCase() === prompt.toLowerCase()) s = s.substring(prompt.length).replace(/^ +/, '');
  return s;
}

/* ---------- targets: an IPv4 address, a MAC address, or a dotted host name ---------- */

function targetOf(token) {
  let sig = '';
  let body = token;
  if (body.charAt(0) === '@') { sig = '@'; body = body.substring(1); }
  const low = body.toLowerCase();
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(body)) return { kind: 'ip4', sig: sig, v: sig + body };
  if (/^[0-9a-f]{2}([-:][0-9a-f]{2}){5}$/.test(low) || /^[0-9a-f]{4}(\.[0-9a-f]{4}){2}$/.test(low)) return { kind: 'mac', sig: sig, v: sig + low };
  if (/^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/.test(low) && /[a-z]/.test(low)) return { kind: 'name', sig: sig, v: sig + low };
  return null;
}

// An IPv4 address of two or three parts, filled out the way Windows reads it: the last part fills
// the bytes that are left (127.1 is 127.0.0.1, 127.256 is 127.0.1.0; run on this PC). Only decimal
// parts with no leading zero: Windows reads a leading zero as octal (127.010 is 127.0.0.8, also
// run), so such a part, and anything else, is returned as typed.
function fullIPv4(token) {
  if (!/^(0|[1-9]\d{0,9})(\.(0|[1-9]\d{0,9})){1,2}$/.test(token)) return token;
  const parts = token.split('.');
  const bytes = [];
  for (let p = 0; p < parts.length - 1; p++) {
    const n = Number(parts[p]);
    if (n > 255) return token;
    bytes.push(n);
  }
  const left = 4 - bytes.length;
  let last = Number(parts[parts.length - 1]);
  if (last >= Math.pow(256, left)) return token;
  const tail = [];
  for (let b = 0; b < left; b++) { tail.unshift(last % 256); last = Math.floor(last / 256); }
  return bytes.concat(tail).join('.');
}

// user@host on an ssh line, as one target, or null. The user name keeps its case, and the host does not.
function loginOf(token) {
  const found = /^([A-Za-z_][A-Za-z0-9._-]*)@([^@]+)$/.exec(token);
  if (!found) return null;
  const at = targetOf(found[2]);
  const hostKind = at && at.sig === '' ? at.kind : (looseName(found[2]) ? 'name' : '');
  if (hostKind !== 'ip4' && hostKind !== 'name') return null;
  const host = found[2].toLowerCase();
  return { k: 't', v: found[1] + '@' + host, kind: 'login', sig: '', user: found[1], host: host, hostKind: hostKind };
}

// A one-label host name typed where a dotted name was given.
function looseName(token) {
  const body = token.charAt(0) === '@' ? token.substring(1) : token;
  return /^[A-Za-z0-9][A-Za-z0-9-]*$/.test(body);
}

// The word a label uses for a kind: a host name, or else an address (an IPv4 address, a subnet, a
// MAC address, or an interface, since VERDICTS has no label of its own for an interface). In a
// login, the user name has a label of its own.
function labelKind(kind) {
  if (kind === 'share') return 'path';
  return ['name', 'user', 'path', 'drive'].indexOf(kind) >= 0 ? kind : 'address';
}

// Two values of one kind are the same value: an interface name with its case (Linux names are case
// sensitive) or a value of matcher 6 as read (Windows folds the case, Linux does not), any other value in
// any case.
function sameValue(kind, a, b) { return kind === 'iface' || NEW_KINDS.indexOf(kind) >= 0 ? a === b : a.toLowerCase() === b.toLowerCase(); }

/* ---------- step 3: read a cleaned line the way its system does ---------- */

function word(v) { return { k: 'w', v: v }; }
function sw(v) { return { k: 's', v: v }; }

function plain(token, foldWords) {
  const t = targetOf(token);
  if (t) return { k: 't', v: t.v, kind: t.kind, sig: t.sig };
  return word(foldWords ? token.toLowerCase() : token);
}

function byValue(a, b) { return a.v < b.v ? -1 : (a.v > b.v ? 1 : 0); }

function isMarked(token, marks) { return token.length > 1 && marks.indexOf(token.charAt(0)) >= 0; }

function genericTokens(rest, marks, foldSwitch, foldWords) {
  const out = [];
  for (const token of rest) {
    if (isMarked(token, marks)) {
      const body = token.substring(1);
      out.push(sw('-' + (foldSwitch ? body.toLowerCase() : body)));
    } else out.push(plain(token, foldWords));
  }
  return out;
}

// The words after tracert or pathping.
function traceUnits(rest, name, valueSwitches) {
  // Switch letters exact, host names in any case. The switches before the target, each with its
  // value, are read in any order (-d -h 1 and -h 1 -d both ran). What follows the target stays
  // as typed: Windows refuses a switch there. A switch tracert does not have is read with its
  // value too when one follows it, so a misspelled -w is still one switch off.
  const units = [];
  let i = 0;
  for (; i < rest.length && isMarked(rest[i], '/-'); i++) {
    const body = rest[i].substring(1);
    const next = i + 1 < rest.length && !isMarked(rest[i + 1], '/-') ? rest[i + 1] : null;
    const takes = valueSwitches.indexOf(body) >= 0 || (WINDOWS_SWITCHES[name].indexOf(body) < 0 && i + 2 < rest.length);
    if (takes && next !== null) { units.push(sw('-' + body + ' ' + next)); i++; }
    else units.push(sw('-' + body + (takes ? ' ' : '')));
  }
  // The hyphen left off a switch that takes a value, or the letter left off its hyphen: one unit still.
  if (rest.length === i + 3 && (rest[i] === '-' || valueSwitches.indexOf(rest[i]) >= 0)) { units.push(word(rest[i] + ' ' + rest[i + 1])); i += 2; }
  units.sort(byValue);
  return units.concat(genericTokens(rest.slice(i), '/-', false, true));
}

// One row of rules for each Windows command. A command with no row is compared as typed.
const WINDOWS_ROWS = {
  'ipconfig': function (rest) { return genericTokens(rest, '/-', true, true); },
  'arp': function (rest) { return genericTokens(rest, '/-', true, true); },
  'tracert': function (rest) { return traceUnits(rest, 'tracert', TRACERT_VALUE_SWITCHES); },
  'pathping': function (rest) { return traceUnits(rest, 'pathping', PATHPING_VALUE_SWITCHES); },
  'cd': function (rest) { return cdReading(rest.join(' ')); },
  'route': function (rest) { return genericTokens(rest, '/-', true, true); },
  'ping': function (rest) {
    // Switch letters exact. Each switch, with its value, moves in front of the target. What
    // Windows reads as the same line is read the same (run on this PC): an address of two or
    // three parts is filled out (fullIPv4); -n 4 is dropped, since four echo requests is the
    // default, but not beside -t, because Windows takes the later of the two; and -4 is dropped
    // when the target is an IPv4 address. Before a host name -4 picks the address family, so it stays.
    const switches = [];
    const others = [];
    for (let i = 0; i < rest.length; i++) {
      if (isMarked(rest[i], '/-')) {
        const body = rest[i].substring(1);
        if (PING_VALUE_SWITCHES.indexOf(body) >= 0 && i + 1 < rest.length) { switches.push(sw('-' + body + ' ' + rest[i + 1])); i++; }
        else switches.push(sw('-' + body));
      } else others.push(plain(fullIPv4(rest[i]), true));
    }
    const continuous = switches.some(function (s) { return s.v === '-t'; });
    const toAddress = others.length === 1 && others[0].k === 't' && others[0].kind === 'ip4' && others[0].sig === '';
    const kept = switches.filter(function (s) { return !(s.v === '-n 4' && !continuous) && !(s.v === '-4' && toAddress); });
    return kept.concat(others);
  },
  'netstat': function (rest) {
    // Every word starts with / or -. The letters, in any case, are one set.
    if (!rest.length) return [];
    const letters = [];
    for (const token of rest) {
      if (!/^[\/-][A-Za-z]+$/.test(token)) return genericTokens(rest, '', false, false);   // not a letter set: as typed
      const body = token.substring(1).toLowerCase();
      for (let j = 0; j < body.length; j++) if (letters.indexOf(body.charAt(j)) < 0) letters.push(body.charAt(j));
    }
    letters.sort();
    return [sw('-' + letters.join(''))];
  },
  'nslookup': function (rest) {
    // A hyphen only. The option word exact; ty, typ, type, and any beginning of querytype are one
    // option; the value after = in any case. Options before the name, then the name, then the server.
    const out = [];
    let i = 0;
    for (; i < rest.length && rest[i].charAt(0) === '-' && rest[i].length > 1; i++) {
      const body = rest[i].substring(1);
      const eq = body.indexOf('=');
      let name = eq >= 0 ? body.substring(0, eq) : body;
      const value = eq >= 0 ? body.substring(eq + 1) : null;
      if (name === 'ty' || name === 'typ' || name === 'type' || isPrefix(name, 'querytype')) name = 'type';
      out.push(sw('-' + name + (value === null ? '' : '=' + value.toLowerCase())));
    }
    for (; i < rest.length; i++) out.push(plain(rest[i], true));
    return out;
  },
};

// The words cmd passes to a command, or null when a quote is left open or the line goes on into
// another command. With split, a slash starts a new word (dir One/b, run on this PC).
function cmdWords(text, split) {
  const out = [];
  let cur = '';
  let open = false;
  let started = false;
  for (let i = 0; i < text.length; i++) {
    const c = text.charAt(i);
    if (c === '"') { open = !open; started = true; }
    else if (open) cur += c;
    else if ('|<>&'.indexOf(c) >= 0) return null;
    else if (c === ' ' || (c === '/' && split && started)) {
      if (started) out.push(cur);
      cur = c === '/' ? c : '';
      started = c === '/';
    } else { cur += c; started = true; }
  }
  if (open) return null;
  if (started) out.push(cur);
  return out;
}

// A value with a space in it stands in quotes in its switch: grep -e "disk error" is not grep -e disk error.
function quoted(v) { return v.indexOf(' ') >= 0 ? '"' + v + '"' : v; }
function value(kind, v) { return { k: 't', v: v, kind: kind, sig: '' }; }

// A Windows path, drive, or share, in any case. A .\ in front and a \ at the end add nothing. A place that
// is no name of its own (\, .., ..\..) is a word: it is the answer, never a value of the task.
const FILE_FIRST = /[^.\\\/]\.[^.\\\/]+[\\\/]$/;   // test.txt/ is no file
function windowsValue(kind, typed) {
  if (kind === 'word') return word(typed);
  let v = typed.toLowerCase();
  if (kind === 'user') return v === '*' ? word(v) : value('user', v);
  if (kind === 'host') return value('host', v);   // the computer after shutdown /m and gpresult /s
  if (/^[a-z]:$/.test(v)) return value('drive', v);
  while (v.length > 2 && v.substring(0, 2) === '.\\') v = v.substring(2);
  if (/[^:\\]\\$/.test(v) && !FILE_FIRST.test(v)) v = v.substring(0, v.length - 1);
  if (/^[.\\]*$/.test(v) || v === '*' || v === '*.*') return word(v);
  return value(/^\\\\[^\\]+\\[^\\]/.test(v) ? 'share' : 'path', v);
}

// cd takes the rest of the line as one path, with spaces in it, in quotes or not, and reads / as \
// (all run on this PC). /d counts only right after the name.
function cdReading(text) {
  const out = [];
  let rest = text;
  if (/^\/d( |$)/i.test(rest)) { out.push(sw('-d')); rest = rest.substring(3); }
  const words = cmdWords(rest, false);
  if (!words) return null;
  const path = words.join(' ').replace(/\//g, '\\');
  if (path !== '') out.push(windowsValue('look', path));
  return out;
}

// The units of a line, each a list of tokens: once each and sorted, since neither changes what the
// command does, without the switches another one holds.
function unitTokens(units, holds) {
  const byKey = [];
  for (const unit of units) byKey.push({ key: keyOfToks(unit), toks: unit });
  const gone = [];
  for (const u of byKey) {
    const v = u.toks[0].v.substring(1);
    if (own(holds || {}, v)) for (const h of holds[v]) gone.push('-' + h);
  }
  byKey.sort(function (a, b) { return a.key < b.key ? -1 : (a.key > b.key ? 1 : 0); });
  let toks = [];
  byKey.forEach(function (u, i) {
    if ((i > 0 && u.key === byKey[i - 1].key) || gone.indexOf(u.key) >= 0) return;
    toks = toks.concat(u.toks);
  });
  return toks;
}

// The words after a command of WINDOWS_TOOLS, or null to read them as typed.
function pathToolReading(name, text) {
  const tool = WINDOWS_TOOLS[name];
  const words = cmdWords(text, tool.split === true);
  if (!words) return null;
  const units = [];
  const operands = [];
  for (let i = 0; i < words.length; i++) {
    const w = words[i];
    if (!isMarked(w, tool.dash ? '/-' : '/')) {
      operands.push(windowsValue(tool.operands[Math.min(operands.length, tool.operands.length - 1)], w));
      continue;
    }
    let body = w.substring(1).toLowerCase();
    if (tool.colon) body = body.replace(/^(-?[a-z]):/, '$1');
    const base = body.split(':')[0];
    for (const long of tool.long || []) if (base.length >= (tool.least || 3) && isPrefix(base, long)) body = long + body.substring(base.length);
    if (name === 'net use' && body.length > base.length + 1 && (base === 'user' || oneOff(base, 'user'))) {
      units.push([sw('-' + base + ':'), windowsValue('user', body.substring(base.length + 1))]);
      continue;
    }
    const kind = own(tool.values || {}, body) && i + 1 < words.length ? tool.values[body] : '';
    if (kind) i++;
    if (!kind && own(tool.values || {}, body)) body += ' ';   // its value was left off, so it is another line
    if (kind === 'word') units.push([sw('-' + body + ' ' + quoted(name === 'shutdown' && body === 't' ? words[i].replace(/^0+(?=\d)/, '') : words[i].toLowerCase()))]);
    else units.push(kind ? [sw('-' + body), windowsValue(kind, words[i])] : [sw('-' + body)]);
  }
  const toks = unitTokens(units, tool.holds);
  if (name === 'robocopy' && toks.some(function (t) { return t.v === '-e'; }) && toks.some(function (t) { return t.v === '-purge'; })) {
    return unitTokens(units.concat([[sw('-mir')]]), tool.holds).concat(operands);   // /e /purge is /mir
  }
  return toks.concat(name === 'dir' && operands.length === 1 && operands[0].v === '.' ? [] : operands);
}

// A word that is not an option on an nmap or tcpdump line: a subnet in CIDR form is a target
// there, like an address.
function operand(token) {
  if (SUBNET.test(token)) return { k: 't', v: token, kind: 'ip4', sig: '' };
  return plain(token, false);
}

function everyIn(text, letters) {
  for (let i = 0; i < text.length; i++) if (letters.indexOf(text.charAt(i)) < 0) return false;
  return true;
}

// The words a Linux shell passes to a command: the quotes come off, and a space inside single or
// double quotes stays in its word. A backslash takes the next character as it is. null when a quote
// is left open or a backslash ends the line (the shell would wait for more), and for a ! right
// before a word outside single quotes, which Bash takes for an old line of its history.
function shellWords(text) {
  const out = [];
  let cur = '';
  let open = '';
  let started = false;
  for (let i = 0; i < text.length; i++) {
    const c = text.charAt(i);
    const next = text.charAt(i + 1);
    if (c === '!' && open !== "'" && next !== '' && next !== open && ' =('.indexOf(next) < 0) return null;
    if (open) {
      if (c === open) open = '';
      else if (open === '"' && c === '\\' && next !== '' && '"\\$`'.indexOf(next) >= 0) { cur += next; i++; }
      else cur += c;
    } else if (c === '\\') {
      if (next === '') return null;
      cur += next;
      started = true;
      i++;
    } else if (c === "'" || c === '"') {
      open = c;
      started = true;
    } else if (c === ' ') {
      if (started) out.push(cur);
      cur = '';
      started = false;
    } else {
      cur += c;
      started = true;
    }
  }
  if (open) return null;
  if (started) out.push(cur);
  return out;
}

// The words after the command, read the way getopt reads them. A word that starts with a hyphen is
// an option wherever it sits; unitsOf(word, next) reads it as { units, used }, where each unit is
// the tokens of one option with its value, and used says it took the next word as its value. After
// -- every word is an operand. The units are sorted, since their order does not change what the
// tool does, and the operands follow in the order typed, each read by readOperand into tokens.
// null when a word after -- starts with a hyphen: such a line is read as typed.
function getoptReading(words, unitsOf, readOperand) {
  const units = [];
  const operands = [];
  for (let i = 0; i < words.length; i++) {
    const w = words[i];
    if (w === '--') {
      for (i++; i < words.length; i++) {
        if (words[i].charAt(0) === '-') return null;
        operands.push(words[i]);
      }
      break;
    }
    if (w.length > 1 && w.charAt(0) === '-') {
      const r = unitsOf(w, i + 1 < words.length ? words[i + 1] : null);
      for (const unit of r.units) units.push({ key: unit.map(function (t) { return t.v; }).join(' '), toks: unit });
      if (r.used) i++;
    } else operands.push(w);
  }
  units.sort(function (a, b) { return a.key < b.key ? -1 : (a.key > b.key ? 1 : 0); });
  const toks = [];
  for (const unit of units) for (const t of unit.toks) toks.push(t);
  for (const w of operands) for (const t of readOperand(w)) toks.push(t);
  return toks;
}

// One option word of a tool that reads single letters with getopt: letters joined in one word are
// one option each, and a letter that takes a value takes the rest of the word or the next word.
// A long option is read as typed.
function letterUnits(w, next, valueLetters) {
  if (w.charAt(1) === '-') return { units: [[sw(w)]], used: false };
  const units = [];
  for (let k = 1; k < w.length; k++) {
    const letter = w.charAt(k);
    if (valueLetters.indexOf(letter) >= 0) {
      const joined = w.substring(k + 1);
      const value = joined !== '' ? joined : next;
      if (value !== null) {
        units.push([sw('-' + letter + ' ' + value)]);
        return { units: units, used: joined === '' };
      }
      units.push([sw('-' + letter + ' ')]);   // its value is missing: the space keeps it from reading as one with the next word
      continue;
    }
    units.push([sw('-' + letter)]);
  }
  return { units: units, used: false };
}

// One nmap option word. A long option is read as typed (-traceroute is not --traceroute, and
// --top-ports=25 is not --top-ports 25); a value option takes its value with it, joined
// (-p1-65535 is -p 1-65535) or the next word; each letter after -s is a scan type of its own.
function nmapUnits(w, next) {
  if (w.charAt(1) === '-') {
    if (next !== null && NMAP_VALUE_LONG.indexOf(w.substring(2)) >= 0) return { units: [[sw(w + ' ' + next)]], used: true };
    return { units: [[sw(w)]], used: false };
  }
  const body = w.substring(1);
  if (NMAP_VALUE_ONE_HYPHEN.indexOf(body) >= 0) return next !== null ? { units: [[sw(w + ' ' + next)]], used: true } : { units: [[sw(w)]], used: false };
  if (body.length > 1 && body.charAt(0) === 's' && everyIn(body.substring(1), NMAP_SCAN_LETTERS)) {
    const units = [];
    for (let k = 1; k < body.length; k++) units.push([sw('-s' + body.charAt(k))]);
    return { units: units, used: false };
  }
  if (NMAP_VALUE_LETTERS.indexOf(body.charAt(0)) >= 0) {
    if (body.length > 1) return { units: [[sw('-' + body.charAt(0) + ' ' + body.substring(1))]], used: false };
    if (next !== null) return { units: [[sw(w + ' ' + next)]], used: true };
  }
  return { units: [[sw(w)]], used: false };
}

// One tcpdump option word (letterUnits). The interface after -i is a target of its own, and
// --interface is -i, with its value after = or as the next word (tcpdump(1)). ./ in front of the
// file after -r is the same file.
function tcpdumpUnits(w, next) {
  if (w === '--interface' && next !== null) return { units: [interfaceUnit(next)], used: true };
  if (w.substring(0, 12) === '--interface=' && w.length > 12) return { units: [interfaceUnit(w.substring(12))], used: false };
  const read = letterUnits(w, next, TCPDUMP_VALUE_LETTERS);
  read.units = read.units.map(function (unit) {
    const v = unit[0].v;
    if (v.substring(0, 3) === '-i ' && v.length > 3) return interfaceUnit(v.substring(3));
    return v.substring(0, 5) === '-r ./' ? [sw('-r ' + v.substring(5))] : unit;
  });
  return read;
}
function interfaceUnit(name) { return [sw('-i'), { k: 't', v: name, kind: 'iface', sig: '' }]; }

// tcpdump joins the words of its filter with spaces (tcpdump(1)), so a quoted filter is read word
// by word, the same as the words typed apart. A ! needs no space after it.
function tcpdumpOperand(w) {
  const out = [];
  for (const part of w.split(' ')) {
    if (part.length > 1 && part.charAt(0) === '!') out.push(operand('!'), operand(part.substring(1)));
    else if (part !== '') out.push(operand(part));
  }
  return out;
}

// The words after ip, or null to read them as typed. The options in any order, -stats and
// -statistics as -s; the object by any beginning (ip(8), IP_OBJECTS); no action word means show, and
// list, lst, and ls are show; dev in front of the interface may be left out (ip-address(8),
// ip-link(8)); in ip link set, up or down may come before the interface. A lone s after link is set,
// which ip looks up first.
function ipReading(rest) {
  const options = [];
  let i = 0;
  for (; i < rest.length && isMarked(rest[i], '-'); i++) {
    const body = rest[i].substring(1);
    options.push(sw('-' + (isPrefix(body, 'stats') || isPrefix(body, 'statistics') ? 's' : body)));
  }
  let object = '';
  for (const name of IP_OBJECTS) if (!object && i < rest.length && isPrefix(rest[i], name)) object = name;
  if (object === 'neighbour') object = 'neighbor';
  if (['address', 'link', 'neighbor', 'route'].indexOf(object) < 0) return null;
  let words = rest.slice(i + 1);
  const verb = words.length ? words[0] : 'show';
  const set = object === 'link' && isPrefix(verb, 'set');
  if (set) words = ['set'].concat(words.slice(1));
  const show = isPrefix(verb, 'show') || isPrefix(verb, 'list') || isPrefix(verb, 'lst');
  if (show && !set) words = ['show'].concat(words.slice(1));
  if (object === 'address' || object === 'link') {
    if (words[0] === 'show' && words.length === 3 && words[1] === 'dev') words.splice(1, 1);
    if (object === 'link' && words[0] === 'set') {
      const at = words.indexOf('dev');
      if (at > 0 && at < words.length - 1 && words[at + 1] !== 'up' && words[at + 1] !== 'down') words.splice(at, 1);
      if (words.length === 3 && (words[1] === 'up' || words[1] === 'down')) words = ['set', words[2], words[1]];
    }
  }
  options.sort(byValue);
  return options.concat([word(object)], words.map(function (w) { return isMarked(w, '-') ? sw(w) : plain(w, false); }));
}

// The words after dig (dig(1)): the server wherever it sits, the options and the + words in any
// order, the record type in any case, by itself or after -t, and the class IN left out. A type typed
// by itself before the name is marked early: dig takes it, and here it is Not counted (freeForm).
function digReading(rest) {
  const servers = [];
  const options = [];
  const names = [];
  const plus = [];
  let type = null;
  for (let i = 0; i < rest.length; i++) {
    const w = rest[i];
    if (w.charAt(0) === '@') { servers.push(plain(w, false)); continue; }
    if (w.charAt(0) === '+') { plus.push(word(w)); continue; }
    if (isMarked(w, '-')) {
      const read = letterUnits(w, i + 1 < rest.length ? rest[i + 1] : null, DIG_VALUE_LETTERS);
      if (read.used) i++;
      for (const unit of read.units) {
        const v = unit[0].v;
        const named = v.substring(0, 3) === '-t ' ? v.substring(3).toUpperCase() : '';
        if (named && DIG_TYPES.indexOf(named) >= 0) {
          if (type) return null;
          type = { k: 'w', v: named, rr: true };
        } else if (v.substring(0, 3) === '-x ') options.push([sw('-x'), plain(v.substring(3), false)]);
        else options.push(unit);
      }
      continue;
    }
    const upper = w.toUpperCase();
    if (DIG_TYPES.indexOf(upper) >= 0) {
      if (type) return null;
      type = { k: 'w', v: upper, rr: true, early: names.length === 0 };
    } else if (upper !== 'IN') names.push(plain(w, false));
  }
  options.sort(function (a, b) { return byValue(a[0], b[0]); });
  plus.sort(byValue);
  let toks = servers;
  for (const unit of options) toks = toks.concat(unit);
  if (type && type.early) toks = toks.concat([type], names);
  else toks = toks.concat(names, type ? [type] : []);
  return toks.concat(plus);
}

// The words after ssh, or null to read them as typed. ssh.c reads options before and after the
// host, and joins the words of the remote command with spaces, so the command reads the same in
// quotes and with none.
function sshReading(rest) {
  const words = shellWords(rest.join(' '));
  if (!words) return null;
  const options = [];
  let host = null;
  let i = 0;
  for (; i < words.length; i++) {
    const w = words[i];
    if (w === '--') return null;
    if (isMarked(w, '-')) {
      const read = letterUnits(w, i + 1 < words.length ? words[i + 1] : null, SSH_VALUE_LETTERS);
      for (const unit of read.units) options.push(unit[0]);
      if (read.used) i++;
    } else if (host === null && w.indexOf(' ') < 0) host = loginOf(w) || plain(w, false);
    else break;
  }
  options.sort(byValue);
  const command = words.slice(i).join(' ').split(' ').filter(Boolean).map(word);
  // The command in quotes with no host before it is a host left off. A host inside the quotes is no host.
  if (host === null && command.length && (targetOf(command[0].v) || loginOf(command[0].v))) return null;
  return options.concat(host ? [host] : [], command);
}

// The words after a Linux netstat: letters and long options are one set, in any order, joined or
// apart, letters in their own case (netstat(8)). Anything else, -A with its value too, is read as typed.
function netstatReading(rest) {
  const letters = [];
  for (const w of rest) {
    const body = own(NETSTAT_LONG, w) ? NETSTAT_LONG[w] : (/^-[A-Za-z0-9]+$/.test(w) && w.indexOf('A') < 0 ? w.substring(1) : '');
    if (!body) return null;
    for (let i = 0; i < body.length; i++) if (letters.indexOf(body.charAt(i)) < 0) letters.push(body.charAt(i));
  }
  letters.sort();
  return letters.length ? [sw('-' + letters.join(''))] : [];
}

// A Linux path keeps its case. A ./ in front and a / at the end add nothing. A place that is no name of its
// own (/, .., ~, -) is a word: it is the answer, never a value of the task.
function linuxPath(typed) {
  let v = typed;
  while (v.length > 2 && v.substring(0, 2) === './') v = v.substring(2);
  while (v.length > 1 && v.charAt(v.length - 1) === '/' && !FILE_FIRST.test(v)) v = v.substring(0, v.length - 1);
  return /^[.\/]*$/.test(v) || v === '~' || v === '-' || v === '*' ? word(v) : value('path', v);
}

function linuxValue(kind, typed) {
  if (kind === 'path') return linuxPath(typed);
  if (kind === 'user') return value('user', typed);
  if (kind === 'mode') return word(typed.replace(/^0(\d{3})$/, '$1'));   // chmod 0644 is chmod 644
  if (kind === 'url') {
    // curl reads a web address with no scheme as http.
    const found = /^(https?:\/\/)?([^\/]+)(\/.*)?$/i.exec(typed);
    if (!found) return word(typed);
    const scheme = (found[1] || '').toLowerCase().replace('http://', '');
    const page = found[3] && found[3] !== '/' ? found[3] : '';
    return scheme || page ? value('url', scheme + found[2].toLowerCase() + page) : plain(found[2], false);
  }
  return word(typed);
}

// A text grep -i searches for: its capitals do not matter, but a letter after a backslash keeps its case
// (\W is not \w).
function foldPattern(v) { return v.replace(/\\?[^\\]/g, function (c) { return c.length > 1 ? c : c.toLowerCase(); }); }

// The words after a command of LINUX_TOOLS, read with getopt's rules, or null to read them as typed:
// a quote left open, or a line that goes on into another command. readLine has cut a line at its pipes.
function linuxToolReading(name, rest) {
  const tool = LINUX_TOOLS[name];
  const words = /[|<>;&]/.test(rest.join(' ')) ? null : shellWords(rest.join(' '));
  if (!words) return null;
  const units = [];
  const operands = [];
  let ended = false;
  const add = function (letter, given) {
    const l = own(tool.same || {}, letter) ? tool.same[letter] : letter;
    if (own(tool.kinds || {}, l) && given) units.push([sw('-' + l), linuxValue(tool.kinds[l], given)]);
    else units.push([sw('-' + l + (given !== null || tool.values.indexOf(l) >= 0 ? ' ' + quoted(given || '') : ''))]);
  };
  for (let i = 0; i < words.length; i++) {
    const w = words[i];
    const next = i + 1 < words.length ? words[i + 1] : null;
    const mode = name === 'chmod' && !operands.length && /^-[rwxXst]+$/.test(w);   // chmod -x takes a right away
    if (!ended && w === '--') ended = true;
    else if (name === 'su' && w === '-' && !operands.length) add('l', null);
    else if (ended || mode || w.length < 2 || w.charAt(0) !== '-') operands.push(w);
    else if (w.charAt(1) === '-') {
      const eq = w.indexOf('=');
      const long = eq > 0 ? w.substring(0, eq) : w;
      if (name === 'curl' && w === '--url' && next !== null) { operands.push(next); i++; }   // --url in front of the address (curl(1))
      else if (!own(tool.long || {}, long)) units.push([sw(w)]);
      else {
        const letter = tool.long[long];
        if (eq > 0) add(letter, w.substring(eq + 1));
        else if (tool.values.indexOf(letter) >= 0 && next !== null) { add(letter, next); i++; }
        else add(letter, null);
      }
    } else {
      const read = letterUnits(w, next, tool.values);
      for (const unit of read.units) add(unit[0].v.charAt(1), unit[0].v.length > 2 ? unit[0].v.substring(3) : null);
      if (read.used) i++;
    }
  }
  if (tool === GREP && units.some(function (u) { return u[0].v === '-i'; })) {
    // The text is the first word that is no option, or the value of -e. With -e or -f the first word is a file.
    if (operands.length && !units.some(function (u) { return /^-(e |f |-regexp|-file(=|$))/.test(u[0].v); })) operands[0] = foldPattern(operands[0]);
    for (const u of units) if (u[0].v.substring(0, 3) === '-e ') u[0] = sw('-e ' + foldPattern(u[0].v.substring(3)));
  }
  if (name === 'su' && operands.length === 1 && operands[0] === 'root') operands.shift();                                  // su is su root
  if ((name === 'ls' || name === 'du') && operands.length === 1 && operands[0] === '.') operands.pop();   // the default
  if (name === 'cd' && operands.length === 1 && operands[0] === '~') operands.pop();
  return unitTokens(units).concat(operands.map(function (w, i) { return linuxValue(tool.operands[Math.min(i, tool.operands.length - 1)], w); }));
}

// The words after find (find(1)): the places, then the tests in the order typed. No place is this folder.
function findReading(rest) {
  const words = shellWords(rest.join(' '));
  if (!words) return null;
  const out = [];
  let i = 0;
  for (; i < words.length && !/^[-(!]/.test(words[i]); i++) out.push(linuxPath(words[i]));
  if (!out.length) out.push(word('.'));
  for (; i < words.length; i++) {
    const w = words[i];
    out.push(isMarked(w, '-') ? sw(w) : word(w));
    if (['-name', '-iname', '-user'].indexOf(w) >= 0 && i + 1 < words.length) { i++; out.push(value(w === '-user' ? 'user' : 'path', words[i])); }
  }
  return out;
}

// The words after ps (ps(1)): letters with no hyphen are one set, letters with one another, and -A is -e.
// ps -aux reads as ps aux, as ps itself does when there is no user x.
function psReading(rest) {
  const units = [];
  for (let i = 0; i < rest.length; i++) {
    const w = rest[i];
    const letters = w.replace(/^-/, '').split('').sort().join('');
    if (/^[A-Za-z]+$/.test(w) || letters === 'aux') units.push([word(letters)]);
    else if (isMarked(w, '-') && w.charAt(1) !== '-') {
      const read = letterUnits(w, i + 1 < rest.length ? rest[i + 1] : null, 'CGgOopqstUu');
      for (const unit of read.units) {
        const v = unit[0].v;
        units.push(/^-[uU] ./.test(v) ? [sw('-u'), value('user', v.substring(3))] : [sw(v === '-A' ? '-e' : v)]);
      }
      if (read.used) i++;
    } else return null;
  }
  return unitTokens(units);
}

// The words after a sudo that has an option of its own (sudo -i, sudo -u sam ls): its options, then the
// command as typed.
function sudoReading(rest) {
  const units = [];
  let i = 0;
  for (; i < rest.length && isMarked(rest[i], '-'); i++) {
    if (rest[i] === '-u' && i + 1 < rest.length) { units.push([sw('-u'), value('user', rest[i + 1])]); i++; }
    else units.push([sw(rest[i] === '--login' ? '-i' : rest[i])]);
  }
  return unitTokens(units).concat(rest.slice(i).map(word));
}

// The words after systemctl, as typed, but a service by its full name is the service: sshd.service is sshd
// (systemctl(1): a name with no suffix gets .service). The job (status), any other suffix, a path, a pattern,
// and the value of an option stay as typed.
function systemctlReading(rest) {
  let job = false;
  return rest.map(function (w, i) {
    if (isMarked(w, '-')) return sw(w);
    if (i > 0 && SYSTEMCTL_VALUE_OPTION.test(rest[i - 1])) return plain(w, false);
    const service = job ? /^([^\/*?\[\]]+)\.service$/.exec(w) : null;
    job = true;
    return service ? word(service[1]) : plain(w, false);
  });
}

// One row of rules for each Linux command whose words are read the way getopt reads them. A row
// takes the words after the command and returns their tokens, or null to read the line as typed.
const LINUX_ROWS = {
  'ip': ipReading,
  'dig': digReading,
  'ssh': sshReading,
  'netstat': netstatReading,
  'find': findReading,
  'ps': psReading,
  'sudo': sudoReading,
  'systemctl': systemctlReading,
  'ping': function (rest) {
    return getoptReading(rest, function (w, next) { return letterUnits(w, next, PING_VALUE_LETTERS); }, function (w) { return [plain(w, false)]; });
  },
  'traceroute': function (rest) {
    return getoptReading(rest, function (w, next) {
      return letterUnits(own(TRACEROUTE_LONG, w) ? TRACEROUTE_LONG[w] : w, next, TRACEROUTE_VALUE_LETTERS);
    }, function (w) { return [plain(w, false)]; });
  },
  'nmap': function (rest) {
    // Everything that is not an option or an option's value is a target (Nmap reference guide,
    // Target Specification), so options may come before or after the targets, in any order.
    return getoptReading(rest, nmapUnits, function (w) { return [operand(w)]; });
  },
  'tcpdump': function (rest) {
    // The shell takes the quotes off: "arp", 'arp', and arp are one filter. Options may come after
    // the filter (tcpdump(1) accepts the filter first).
    const words = shellWords(rest.join(' '));
    return words ? getoptReading(words, tcpdumpUnits, tcpdumpOperand) : null;
  },
};

// The commands of a line with a pipe, or null: no pipe, a quote left open, nothing on one side of a pipe, or
// another mark of the shell (< > ; & and, on Windows, ^). A pipe in quotes or after a backslash is no pipe.
function pipeParts(text, system) {
  const linux = system === 'linux';
  const out = [];
  let cur = '';
  let open = '';
  for (let i = 0; i < text.length; i++) {
    const c = text.charAt(i);
    if (linux && c === '\\' && open !== "'") { cur += c + text.charAt(i + 1); i++; continue; }
    if (open) { if (c === open) open = ''; }
    else if (c === '"' || (linux && c === "'")) open = c;
    else if ('<>;&'.indexOf(c) >= 0 || (!linux && c === '^')) return null;
    else if (c === '|') { out.push(cur); cur = ''; continue; }
    cur += c;
  }
  out.push(cur);
  if (open || out.length < 2) return null;
  const parts = out.map(function (p) { return p.replace(/^ +| +$/g, ''); });
  return parts.indexOf('') >= 0 ? null : parts;
}

// The words after a Linux command, as tokens.
function linuxTokens(name, rest) {
  let row = null;
  if (own(LINUX_TOOLS, name)) row = linuxToolReading(name, rest);
  else if (own(LINUX_ROWS, name)) row = LINUX_ROWS[name](rest);
  return row || rest.map(function (token) { return token.charAt(0) === '-' && token.length > 1 ? sw(token) : plain(token, false); });
}

// A Windows command after a pipe: its name and switches in any case, as cmd and findstr take them (run on this
// PC). findstr's text loses its double quotes, and its capitals count unless /i stands before it. find
// refuses a text with no quotes, so there, and after every other command, the words stay as typed.
function pipedWindowsTokens(part) {
  const words = part.split(' ');
  const name = words[0].toLowerCase().replace(/\.exe$/, '');
  const read = name === 'findstr' ? cmdWords(words.slice(1).join(' '), false) : null;
  let anyCase = false;
  return [word(name)].concat((read || words.slice(1)).map(function (w) {
    if (isMarked(w, '/-')) {
      // The text after /c: keeps its capitals too, and a switch with a space in it was typed in quotes.
      const colon = w.indexOf(':') > 0 ? w.indexOf(':') : w.length;
      const body = w.substring(1, colon).toLowerCase();
      if (body === 'i') anyCase = true;
      return sw(quoted('-' + body + (anyCase ? w.substring(colon).toLowerCase() : w.substring(colon))));
    }
    return word(anyCase && read ? w.toLowerCase() : w);
  }));
}

// A part of a Linux line that is not the line without a pipe: a * in quotes is no pattern of the shell (a text
// for grep may hold one), cat and grep take no slash after a file, and .//srv is no /srv.
function keepsAsTyped(name, part) {
  if (/(^|[ "'])\.\/\//.test(part)) return true;
  if (name === 'cat' || LINUX_TOOLS[name] === GREP) return /\/["']?( |$)/.test(part);
  return own(LINUX_TOOLS, name) && /"[^"]*[*?\[][^"]*"|'[^']*[*?\[][^']*'|\\[*?\[]/.test(part);
}

const PIPE = '\n';   // no cleaned line holds one
function pipeAt(toks) { return toks.map(function (t) { return t.k === 's' ? t.v : ''; }).indexOf(PIPE); }

// A line with a pipe, one command at a time: the first as it is read alone, and after each pipe a command with
// its name in the case typed. null for a line that is read whole.
function pipedReading(text, system, asRoot) {
  const parts = system === 'linux' || system === 'windows' ? pipeParts(text, system) : null;
  if (!parts) return null;
  const out = readLine(parts[0], system, asRoot);
  if (system === 'windows' && WINDOWS_PIPED.indexOf(out.name) < 0) return null;
  if (system === 'linux' && keepsAsTyped(out.name, parts[0])) return null;
  for (const part of parts.slice(1)) {
    const words = part.split(' ');
    const bare = system === 'linux' ? shellWords(words[0]) : null;   // the name may stand in quotes
    const name = bare && bare.length === 1 ? bare[0] : words[0];
    if (system === 'linux' && keepsAsTyped(name, part)) return null;
    out.toks = out.toks.concat([sw(PIPE)], system === 'windows' ? pipedWindowsTokens(part) : [word(name)].concat(linuxTokens(name, words.slice(1))));
  }
  // A folder or another value of matcher 6 typed wrong still uses a try here. A file name (pump.log) never did.
  for (const t of out.toks) if (NEW_KINDS.indexOf(t.kind) >= 0 && !targetOf(t.v)) t.piped = true;
  out.key = keyOfToks(out.toks);
  return out;
}

/**
 * Step 3. Reads a cleaned line the way its system does.
 * Returns { system, first, name, toks, key }: first is the command word as typed (what a
 * Not recognized label names), name is the command as read, and key is what is compared. With
 * asRoot, a leading sudo is kept as a word of the line: a stored line of the command has one, so it is
 * part of the answer. Without it, a leading sudo is dropped.
 */
export function readLine(text, system, asRoot) {
  const out = { system: system, first: '', name: '', toks: [], key: '' };
  if (typeof text !== 'string' || text === '') return out;
  const piped = pipedReading(text, system, asRoot);
  if (piped) return piped;
  let parts = text.split(' ');
  let toks;
  if (system === 'windows') {
    // cmd splits the name at a slash (ipconfig/all), and cd at a period or a backslash (cd.., cd\\).
    // The name in any case, without .exe. net use and net user are names of two words.
    const glued = /^(cd|chdir)([.\\].*)$/i.exec(parts[0]);
    if (glued) parts = [glued[1], glued[2]].concat(parts.slice(1));
    const slash = parts[0].indexOf('/');
    if (slash > 0) parts = [parts[0].substring(0, slash), parts[0].substring(slash)].concat(parts.slice(1));
    out.first = parts[0];
    let name = parts[0].toLowerCase();
    if (name.length > 4 && name.substring(name.length - 4) === '.exe') name = name.substring(0, name.length - 4);
    if (own(WINDOWS_ALIAS, name)) name = WINDOWS_ALIAS[name];
    let rest = parts.slice(1);
    const net = name === 'net' && rest.length ? rest[0].toLowerCase() : '';
    if (net === 'use' || net === 'user' || net === 'users') { name = net === 'use' ? 'net use' : 'net user'; rest = rest.slice(1); }
    let read = null;
    if (own(WINDOWS_TOOLS, name)) read = pathToolReading(name, rest.join(' '));
    else if (own(WINDOWS_ROWS, name)) read = WINDOWS_ROWS[name](rest);
    toks = [word(name)].concat(read || genericTokens(rest, '', false, false));
  } else if (system === 'linux') {
    // Case matters, except the first letter of the line (a phone capitalizes it) and a DNS name.
    // A leading sudo is dropped.
    const typedFirst = parts[0];
    parts = parts.slice(0);
    parts[0] = typedFirst.charAt(0).toLowerCase() + typedFirst.substring(1);
    const root = parts[0] === 'sudo' && parts.length > 1 && parts[1].charAt(0) !== '-';
    if (root) { parts.shift(); out.first = parts[0]; }
    else out.first = typedFirst;
    const rest = parts.slice(1);
    toks = [word(parts[0])];
    if (root && asRoot) toks.push(sw('(sudo)'));
    toks = toks.concat(linuxTokens(parts[0], rest));
  } else {
    // Router and switch: any case. sh, sho, and show are show, and config t is configure
    // terminal (DEVICE_SHORT, CONFIGURE_MIN). Every other word as typed.
    out.first = parts[0];
    toks = [];
    for (let p = 0; p < parts.length; p++) {
      let w = parts[p].toLowerCase();
      if (p === 0) for (const pair of DEVICE_SHORT) if (w.length >= pair[1] && isPrefix(w, pair[0])) w = pair[0];
      if (p === 0 && w.length >= CONFIGURE_MIN && isPrefix(w, 'configure')) w = 'configure';
      if (p === 1 && toks[0].v === 'configure' && isPrefix(w, 'terminal')) w = 'terminal';
      toks.push(p === 0 ? word(w) : plain(w, true));
    }
  }
  out.toks = toks;
  out.name = toks[0].v;
  out.key = keyOfToks(toks);
  return out;
}

/* ---------- which targets the task gave ---------- */

// True when the text prints a value as a word of its own, or prints it in parts: D:\Maps when it prints
// D: and Maps, \\srv1\maps when it prints srv1 and maps, and team:web when it prints team and web. Drive E and
// the E drive print E: (a drive is left out: it may be the word a).
function printsValue(text, v) {
  for (let at = text.indexOf(v); at >= 0; at = text.indexOf(v, at + 1)) {
    if ((at === 0 || /[\s"'(]/.test(text.charAt(at - 1))) && /^[\\\/]?('s)?["'.,!;:)\]}?]*(\s|$)/.test(text.substring(at + v.length))) return true;
  }
  if (v === '..' || v === '~') return true;
  if (/^[b-z]:$/i.test(v) && new RegExp('\\bdrive ' + v.charAt(0) + '\\b|(^|\\s)' + v.charAt(0) + ' drive\\b', 'i').test(text)) return true;
  const cut = Math.max(v.lastIndexOf('\\'), v.lastIndexOf('/'), v.lastIndexOf(':') === v.length - 1 ? -1 : v.lastIndexOf(':'));
  if (cut < 0) return false;
  const tail = v.substring(cut + 1);
  const head = v.substring(0, cut);
  return (tail === '' || printsValue(text, tail)) && (/^[\\\/]*$/.test(head) ? tail !== '' : printsValue(text, head));
}

/**
 * The addresses and host names of the stored lines that the task prints as whole words. With the
 * system 'linux', also a subnet in CIDR form on an nmap or tcpdump line and the interface after
 * tcpdump's -i, as readLine reads them (matcher 4), and the user@host of an ssh line when the task
 * prints both parts, together or apart (matcher 5). With 'windows' or 'linux', also each path, drive, share,
 * user name, and web address as readLine reads it (matcher 6), printed whole or in parts. A wrong value of the same kind in the same place
 * then costs no try. The task is split at spaces. A period, comma, question mark, exclamation
 * mark, semicolon, colon, or closing bracket at the end of a word is dropped, and case does not
 * matter. An @ in front of a server in a line is dropped. 127.0.0.1 and localhost are never given.
 * specFromItem passes the system. The content check also calls this without one, for what a task
 * and an output must print: there a subnet or an interface is not asked for.
 */
export function givenTargets(task, lines, system) {
  const words = [];
  for (const w of String(task === undefined || task === null ? '' : task).split(/\s+/)) {
    const bare = w.replace(/[.,!;:)\]}?]+$/, '').toLowerCase();
    if (bare) words.push(bare);
  }
  const out = [];
  const seen = [];
  const asTyped = String(task === undefined || task === null ? '' : task).replace(/[\u2018\u2019]/g, "'").replace(/[\u201c\u201d]/g, '"');
  const text = asTyped.toLowerCase();
  const unprinted = [];
  for (const line of Array.isArray(lines) ? lines : []) {
    if (typeof line !== 'string') continue;
    const values = [];
    if (system === 'windows' || system === 'linux') {
      for (const tok of readLine(cleanLine(line, system), system).toks) {
        const low = tok.v.toLowerCase();
        if (tok.k !== 't' || NEW_KINDS.indexOf(tok.kind) < 0 || out.indexOf(tok.v) >= 0) continue;
        // Linux tells Docs from docs, so the task prints the very word there.
        if (!(system === 'linux' && tok.kind !== 'url' ? printsValue(asTyped, tok.v) : printsValue(text, low))) { unprinted.push(low); continue; }
        seen.push(low);
        out.push(tok.v);
      }
    }
    for (const part of line.split(' ')) {
      const body = part.charAt(0) === '@' ? part.substring(1) : part;
      if (body && targetOf(body)) values.push(body);
    }
    if (system === 'linux') {
      for (const tok of readLine(cleanLine(line, system), system).toks) {
        if (tok.k === 't' && (tok.kind === 'iface' || SUBNET.test(tok.v))) values.push(tok.v);
        if (tok.kind === 'login' && words.indexOf(tok.v.toLowerCase()) < 0 && words.indexOf(tok.user.toLowerCase()) >= 0
          && words.indexOf(tok.host) >= 0) words.push(tok.v.toLowerCase());
        if (tok.kind === 'login') values.push(tok.v);
      }
    }
    for (const body of values) {
      const low = body.toLowerCase();
      if (NEVER_GIVEN.indexOf(low) >= 0 || seen.indexOf(low) >= 0 || unprinted.indexOf(low) >= 0) continue;
      if (words.indexOf(low) >= 0) { seen.push(low); out.push(body); }
    }
  }
  return out;
}

function isGiven(tok, given) {
  if (tok.k === 's' || tok.piped) return false;
  const body = (tok.v.charAt(0) === '@' ? tok.v.substring(1) : tok.v).toLowerCase();
  for (const g of given) if (String(g).toLowerCase() === body) return true;
  return false;
}

/* ---------- steps 4 to 6 ---------- */

// A command whose stored lines have a leading sudo asks for it.
function asksRoot(spec) {
  if (spec.system !== 'linux') return false;
  for (const group of Array.isArray(spec.groups) ? spec.groups : []) {
    for (const line of Array.isArray(group) ? group : []) if (typeof line === 'string' && line.substring(0, 5) === 'sudo ') return true;
  }
  return false;
}

function readStored(line, system, asRoot) {
  if (typeof line !== 'string') return null;
  const reading = readLine(cleanLine(line, system), system, asRoot);
  return reading.toks.length ? reading : null;
}

// Every stored line of a spec, read once: { group, line, reading }.
function storedReadings(spec) {
  const out = [];
  const groups = Array.isArray(spec.groups) ? spec.groups : [];
  for (let g = 0; g < groups.length; g++) {
    for (const line of Array.isArray(groups[g]) ? groups[g] : []) {
      const reading = readStored(line, spec.system, asksRoot(spec));
      if (reading) out.push({ group: g, line: line, reading: reading });
    }
  }
  return out;
}

// The alsoWorks lines of a spec, read the same way as stored lines: { line, reading }.
function alsoReadings(spec) {
  const out = [];
  for (const line of Array.isArray(spec.alsoWorks) ? spec.alsoWorks : []) {
    const reading = readStored(line, spec.system, asksRoot(spec));
    if (reading) out.push({ line: line, reading: reading });
  }
  return out;
}

function findAccepted(stored, typed) {
  for (const s of stored) if (s.reading.key === typed.key) return s;
  return null;
}

// Each typed word is the stored word in the same place, or a beginning of it at least two
// letters long in the first place and one letter after it. Only plain words: an address, a host
// name, or a switch is typed whole.
function shortFormOf(T, S) {
  if (T.length !== S.length) return false;
  for (let i = 0; i < S.length; i++) {
    if (T[i].v === S[i].v) continue;
    if (S[i].k !== 'w' || T[i].k !== 'w') return false;
    if (T[i].v.length < (i === 0 ? SHORT_WORD_MIN : 1) || !isPrefix(T[i].v, S[i].v)) return false;
  }
  return true;
}

// A word with a space in it, or one that only looks like a switch (rd -s Test), stands in quotes, so the
// key of one line is never the key of another.
function keyOfToks(toks) {
  return toks.map(function (t) { return t.k !== 's' && /^-.| /.test(t.v) ? '"' + t.v + '"' : t.v; }).join(' ');
}

// A typed line without what costs nothing against the stored line S (matcher 5): the switches of
// FREE_SWITCHES that S does not hold, a dig type before the name put after it, a dig type A that S
// leaves out (the default), and -l user with a host read as the user@host S holds. Every other
// token stays, so a line of another job never comes out as S.
function freeForm(typed, S, system) {
  let T = typed.toks;
  const name = typed.name;
  // After a pipe stand another command's switches, so they stay.
  const cut = pipeAt(T);
  if (cut > 0) return freeForm({ name: name, toks: T.slice(0, cut) }, pipeAt(S) > 0 ? S.slice(0, pipeAt(S)) : S, system).concat(T.slice(cut));
  if (S[0].v !== name || !own(FREE_SWITCHES[system] || {}, name)) return T;
  const free = FREE_SWITCHES[system][name];
  const held = S.map(function (t) { return t.v; });
  // Windows reads a switch only before the target.
  const other = function (v) {   // S holds the same switch with another value: -w 4000 when -w 8000 is asked
    return v.indexOf(' ') > 0 && held.some(function (h) { return h.substring(0, v.indexOf(' ') + 1) === v.substring(0, v.indexOf(' ') + 1); });
  };
  const last = system === 'windows' ? T.map(function (t, i) { return i > 0 && t.k !== 's'; }).indexOf(true) : T.length;
  const toIPv4 = T.some(function (t) { return t.k === 't' && (t.kind === 'ip4' || t.hostKind === 'ip4'); });
  T = T.filter(function (t, i) { return !(t.k === 's' && (last < 0 || i < last) && free.indexOf(t.v) >= 0 && held.indexOf(t.v) < 0 && !other(t.v) && (t.v !== '-4' || toIPv4)); });
  if (name === 'dig') {
    const type = T.filter(function (t) { return t.rr; })[0];
    if (type && (type.early || !S.some(function (t) { return t.rr; }))) {
      T = T.filter(function (t) { return t !== type; });
      let at = T.length;
      while (at > 1 && T[at - 1].v.charAt(0) === '+') at--;
      if (type.v !== 'A' || S.some(function (t) { return t.rr; })) T.splice(at, 0, type);
    }
  }
  if (name === 'ssh' && S.some(function (t) { return t.kind === 'login'; }) && !T.some(function (t) { return t.kind === 'login'; })) {
    const user = T.filter(function (t) { return t.k === 's' && t.v.substring(0, 3) === '-l '; });
    const at = T.map(function (t, i) { return i > 0 && t.k !== 's'; }).indexOf(true);
    const login = user.length === 1 && at > 0 ? loginOf(user[0].v.substring(3) + '@' + T[at].v) : null;
    if (login) T = T.map(function (t, i) { return i === at ? login : t; }).filter(function (t) { return t !== user[0]; });
  }
  return T;
}

// A typed line without the slash at the end of a folder with a period in its name (/etc/init.d/). It may as
// well be a file, which takes no slash, so a command that works on files keeps it.
function withoutFolderSlash(typed) {
  const last = pipeAt(typed.toks) > 0 ? pipeAt(typed.toks) : typed.toks.length;   // the first command only
  const files = ['cat', 'nano', 'grep', 'copy', 'cp', 'mv', 'rm'].indexOf(typed.name) >= 0 && !typed.toks.slice(0, last).some(function (t) { return t.v === '-r'; });
  if (files) return typed;
  return { name: typed.name, toks: typed.toks.map(function (t, i) { return i < last && t.kind === 'path' && FILE_FIRST.test(t.v) ? value('path', t.v.substring(0, t.v.length - 1)) : t; }) };
}

// Step 5, a line a real system would run that the tool does not hold (Not counted, no try):
// an alsoWorks line, read the same way as a stored line; an accepted or alsoWorks line with
// something added that costs nothing (freeForm); or on a router or switch, a line with
// the same number of words as an accepted line or an alsoWorks line, each word that line's word
// or a beginning of it. It carries the line it matched, and the group only for a form of an
// accepted line.
function notCounted(stored, also, line, system) {
  const typed = withoutFolderSlash(line);
  for (const a of also) if (a.reading.key === keyOfToks(typed.toks)) return { group: null, line: a.line };
  for (const s of stored) if (keyOfToks(freeForm(typed, s.reading.toks, system)) === s.reading.key) return { group: s.group, line: s.line };
  for (const a of also) if (keyOfToks(freeForm(typed, a.reading.toks, system)) === a.reading.key) return { group: null, line: a.line };
  if (system !== 'router' && system !== 'switch') return null;
  for (const s of stored) if (shortFormOf(typed.toks, s.reading.toks)) return { group: s.group, line: s.line };
  for (const a of also) if (shortFormOf(typed.toks, a.reading.toks)) return { group: null, line: a.line };
  return null;
}

// The shape of a path: where it starts and how many folders deep it goes. cd Drinks and cd \Drinks are not
// one line with two values, so only a path of the same shape is a value typed wrong.
function pathShape(v) {
  return v.split(/[\\\/]/).map(function (part) {
    if (part === '' || part === '..' || part === '~') return part;
    return /^[a-z]:$/.test(part) ? 'd:' : (/[*?]/.test(part) ? '*' : 'x');
  }).join('/');
}

// The shape of a user name: the parts at a colon or a backslash. 755 and u+x are no names.
function userShape(v) { return /[+=]|^\d+$/.test(v) ? '?' : v.replace(/[^:\\]+/g, 'x'); }

// Two given values in each other's place (robocopy D:\Data C:\Data) are another job, no slip.
function swapped(S, T, givenIdx, j) {
  if (NEW_KINDS.indexOf(S[j].kind) < 0 || T[j].v === S[j].v) return false;
  const v = S[j].v;
  if (S[j].kind === 'user' && v.indexOf(':') >= 0 && T[j].v === v.split(':').reverse().join(':')) return true;
  return givenIdx.some(function (k) { return k !== j && S[k].v === T[j].v; });
}

// The line is right except for a target the task gave: a value of the same kind in the place of
// each given target with at least one value different, or every given target left off. In a given
// login the user or the host may be the wrong one. A login turned around (host@user) is no slip,
// and neither is a login with the user left off: that is what the task asks.
function targetSlip(stored, typed, given, system) {
  for (const s of stored) {
    const S = s.reading.toks;
    const T = freeForm(typed, S, system);
    const givenIdx = [];
    for (let a = 1; a < S.length; a++) if (isGiven(S[a], given)) givenIdx.push(a);
    if (!givenIdx.length) continue;
    const firstKind = S[givenIdx[0]].hostKind || S[givenIdx[0]].kind || 'name';
    if (T.length === S.length) {
      let ok = true;
      let differs = null;
      for (let j = 0; j < S.length && ok; j++) {
        if (givenIdx.indexOf(j) >= 0) {
          const want = S[j].kind || 'name';
          const gotKind = T[j].k === 't' ? T[j].kind : (T[j].k === 'w' && want === 'name' && looseName(T[j].v) ? 'name' : null);
          const sigS = S[j].v.charAt(0) === '@' ? '@' : '';
          const sigT = T[j].v.charAt(0) === '@' ? '@' : '';
          // curl reads a web address with or without its scheme, and with or without a page.
          const web = s.reading.name === 'curl' && ['url', 'name', 'ip4'].indexOf(want) >= 0 && ['url', 'name', 'ip4'].indexOf(gotKind) >= 0;
          if ((gotKind !== want && !web) || sigS !== sigT || swapped(S, T, givenIdx, j)) ok = false;
          else if (want === 'login') {
            if (T[j].hostKind !== S[j].hostKind || T[j].user.toLowerCase() === S[j].host) ok = false;
            else if (T[j].v !== S[j].v && differs === null) differs = T[j].host !== S[j].host ? S[j].hostKind : 'user';
          }
          else if ((want === 'path' || want === 'share') && pathShape(T[j].v) !== pathShape(S[j].v)) ok = false;
          else if (want === 'user' && userShape(T[j].v) !== userShape(S[j].v)) ok = false;
          else if (!sameValue(want, T[j].v, S[j].v) && differs === null) differs = want;
        } else if (T[j].v !== S[j].v) ok = false;
      }
      if (ok && differs !== null) return { code: 'wrong-' + labelKind(differs), line: s.line };
    }
    if (T.length === S.length - givenIdx.length) {
      let same = true;
      let t = 0;
      for (let k = 0; k < S.length && same; k++) {
        if (givenIdx.indexOf(k) >= 0) continue;
        if (T[t].v.replace(/ $/, '') !== S[k].v) same = false;
        t++;
      }
      if (same) return { code: labelKind(firstKind) + '-missing', line: s.line };
    }
    // Two or more values of matcher 6, and only one of them left off (copy notes.txt with no place to copy it to).
    if (givenIdx.length >= 2 && T.length === S.length - 1) {
      for (const gone of givenIdx) {
        if (NEW_KINDS.indexOf(S[gone].kind) < 0) continue;
        const left = S.filter(function (t, i) { return i !== gone; });
        if (keyOfToks(left) === keyOfToks(T)) return { code: labelKind(S[gone].kind) + '-missing', line: s.line };
      }
    }
  }
  return null;
}

// One character added, dropped, or changed, or two side by side swapped.
function oneOff(a, b) {
  if (a === b || Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  while (i < a.length && i < b.length && a.charAt(i) === b.charAt(i)) i++;
  if (a.length === b.length) {
    if (a.substring(i + 1) === b.substring(i + 1)) return true;
    return a.charAt(i) === b.charAt(i + 1) && a.charAt(i + 1) === b.charAt(i) && a.substring(i + 2) === b.substring(i + 2);
  }
  return a.length > b.length ? a.substring(i + 1) === b.substring(i) : b.substring(i + 1) === a.substring(i);
}

// A word of a device line one letter off another, long enough to be a slip of the hand.
function misspelledWord(a, b) { return a.length > 3 && b.length > 3 && oneOff(a, b); }

// netstat reads its letters as one set (-on is -no): one letter added, dropped, or changed.
function oneOffSet(a, b) {
  const A = a.substring(1);
  const B = b.substring(1);
  let added = 0;
  let dropped = 0;
  for (let i = 0; i < B.length; i++) if (A.indexOf(B.charAt(i)) < 0) added++;
  for (let i = 0; i < A.length; i++) if (B.indexOf(A.charAt(i)) < 0) dropped++;
  return added + dropped > 0 && added <= 1 && dropped <= 1;
}

// The commands matcher 6 reads.
function isPathTool(name) { return name === 'cd' || name === 'find' || own(WINDOWS_TOOLS, name) || own(LINUX_TOOLS, name); }

// True when a switch, as its command's row reads it, is one the command has.
function realSwitch(name, value) {
  if (value.charAt(0) !== '-' || value.charAt(1) === '-') return false;
  const list = WINDOWS_SWITCHES[name];
  let body = value.substring(1);
  if (isPathTool(name)) {
    const base = body.split(/[ :]/)[0];
    return list.indexOf(base) >= 0 || (name === 'dir' && list.indexOf(base.replace(/^-/, '').charAt(0)) >= 0);
  }
  if (name === 'netstat') {
    if (!/^[a-z]+$/.test(body)) return false;
    for (let i = 0; i < body.length; i++) if (list.indexOf(body.charAt(i)) < 0) return false;
    return true;
  }
  if (name === 'nslookup') {
    const eq = body.indexOf('=');
    const option = eq >= 0 ? body.substring(0, eq) : body;
    if (list.indexOf(option) < 0) return false;
    return option !== 'type' || eq < 0 || NSLOOKUP_TYPES.indexOf(body.substring(eq + 1)) >= 0;
  }
  if ((name === 'ping' || name === 'tracert' || name === 'pathping') && body.indexOf(' ') >= 0) body = body.substring(0, body.indexOf(' '));   // a switch and its value
  return list.indexOf(body) >= 0;
}

// The Misspelled switch slip, no try (Mr. Flauto's word of 2026-11-20): the line is an accepted
// line, read the same way, except for one switch, which is one character off that line's switch
// (one letter of the set for netstat) and is not a switch the command has. A different real
// switch still costs a try (netstat -a when -o is asked). Windows only, where each switch list
// and each row was run on this PC; no Linux or device line can be run here.
function switchTypo(stored, typed, system) {
  if (system !== 'windows') return null;
  const T = typed.toks;
  const name = T.length ? T[0].v : '';
  if (!own(WINDOWS_SWITCHES, name)) return null;
  for (const s of stored) {
    const S = s.reading.toks;
    if (S.length !== T.length || S[0].v !== name) continue;
    let at = 0;
    for (let i = 1; i < S.length && at >= 0; i++) if (S[i].v !== T[i].v) at = at ? -1 : i;
    if (at <= 0 || S[at].k !== 's') continue;
    if (isPathTool(name) && S[at].v.length < 3) continue;   // another letter than /f is a guess, not a slip
    if ((name === 'tracert' || name === 'pathping') && (S[at].v.indexOf(' ') >= 0) !== (T[at].v.indexOf(' ') >= 0)) continue;   // -w8000 is not -w 8000
    if (name === 'dir' && T[at].v.charAt(1) !== S[at].v.charAt(1)) continue;   // dir /h for /a:h is a guess too
    const near = name === 'netstat' && T[at].k === 's' ? oneOffSet(S[at].v, T[at].v) : oneOff(T[at].v, S[at].v);
    if (near && !realSwitch(name, T[at].v)) return { line: s.line };
  }
  return null;
}

// The line without the periods at the end of its words. After a command that takes a path, . and .. are places.
function stripPeriods(text, name) {
  const out = [];
  for (const part of text.split(' ')) {
    const place = isPathTool(name) && /(^|[\\\/])\.+$|^(cd|chdir)\.+$/i.test(part);
    const bare = place ? part : part.replace(/\.+$/, '');
    if (bare !== '') out.push(bare);
  }
  return out.join(' ');
}

/**
 * Step 2: a line that never counts, as { code, word }, or null for any other line.
 *   help, ?, or /? alone lists the commands of the system (help-list).
 *   A command's own help (help-command) is asked the way its system asks it: ?, /?, -?, or --help
 *   as the last word; help or man in front; on Windows /? against the name (ipconfig/?, since cmd
 *   splits the name at a slash); on Linux an ip line that ends in help (ip help, ip addr help), and
 *   an nmap or tcpdump line that ends in -h (nmap -h); on a router or switch ? against the last
 *   word (show?, show ip?). Its word is the command as the
 *   system reads it (ipconfig, ip, show). When that is no command of the system, the line reads
 *   Not recognized with the word as typed (ifconfig /? on Windows).
 *   cls on Windows and clear on Linux clear the box (clear-screen). exit is ignored-word.
 */
function neverCounted(text, system) {
  const low = text.toLowerCase();
  if (LIST_WORDS.indexOf(low) >= 0) return { code: 'help-list', word: null };
  let parts = text.split(' ');
  if (system === 'windows') {
    const slash = parts[0].indexOf('/');
    if (slash > 0) parts = [parts[0].substring(0, slash), parts[0].substring(slash)].concat(parts.slice(1));
  }
  const last = parts[parts.length - 1];
  const device = system === 'router' || system === 'switch';
  let asked = null;
  if (parts.length > 1 && HELP_LAST_WORDS.indexOf(last.toLowerCase()) >= 0) asked = parts.slice(0, -1);
  else if (parts.length > 1 && HELP_FIRST_WORDS.indexOf(parts[0].toLowerCase()) >= 0) asked = parts.slice(1);
  else if (system === 'linux' && parts.length > 1 && last === 'help' && readLine(text, system).name === 'ip') asked = parts.slice(0, -1);
  else if (system === 'linux' && parts.length > 1 && last === '-h' && H_HELP_TOOLS.indexOf(readLine(text, system).name) >= 0) asked = parts.slice(0, -1);
  else if (device && last.length > 1 && last.charAt(last.length - 1) === '?') asked = parts.slice(0, -1).concat([last.substring(0, last.length - 1)]);
  if (asked) {
    // man 1 ls and man -k ls name ls after a section or an option.
    while (system === 'linux' && parts[0].toLowerCase() === 'man' && asked.length > 1 && /^(\d|-.*)$/.test(asked[0])) asked.shift();
    const read = readLine(asked.join(' '), system);
    const name = system === 'linux' ? read.name : read.name.toLowerCase();
    if (knownOn(system, name)) return { code: 'help-command', word: name };
    return { code: 'not-recognized', word: read.first };
  }
  if (own(CLEAR_WORDS, system)) {
    const read = readLine(text, system);
    if (read.toks.length === 1 && read.name === CLEAR_WORDS[system]) return { code: 'clear-screen', word: null };
  }
  if (IGNORED_WORDS.indexOf(low) >= 0) return { code: 'ignored-word', word: null };
  return null;
}

// Every result has the same ten fields. Those that do not apply are null.
function result(code, typed, more) {
  const v = VERDICTS[code];
  const m = more || {};
  return {
    verdict: v.verdict,
    code: code,
    counts: v.counts,
    keepLine: v.keepLine,
    typed: typed,
    group: m.group === undefined ? null : m.group,
    line: m.line === undefined ? null : m.line,
    exact: m.exact === undefined ? null : m.exact,
    word: m.word === undefined ? null : m.word,
    runsOn: m.runsOn === undefined ? null : m.runsOn,
  };
}

/**
 * Steps 1 to 6 on a spec. The case table calls this; the page calls matchLine.
 *   spec  { system, groups: [[line, ...], ...], given: [target, ...], alsoWorks: [line, ...] }
 *   ctx   what buildContext returns, made once for all the commands of an exam
 * Returns { verdict, code, counts, keepLine, typed, group, line, exact, word, runsOn }:
 *   verdict   accepted, miss, slip, or ignored (VERDICTS)
 *   typed     the cleaned line
 *   group     the answer group that matched (accepted), or that a short form belongs to
 *   line      the stored or alsoWorks line that matched
 *   exact     true when the line was typed exactly as stored (accepted only)
 *   word      the command word: as typed for Not recognized and Not in this tool, as read for
 *             Wrong command and for the command whose help a Help line asks for
 *   runsOn    the systems another system's command runs on (Wrong command only)
 */
export function matchSpec(spec, raw, ctx) {
  const sp = spec || {};
  const system = sp.system;
  const given = Array.isArray(sp.given) ? sp.given : [];
  const text = cleanLine(raw, system);
  if (text === '') return result('empty', text);
  const stored = storedReadings(sp);
  const typed = readLine(text, system, asksRoot(sp));
  const hit = findAccepted(stored, typed);
  const never = neverCounted(text, system);
  if (never && !(hit && (never.code === 'help-command' || typed.name === 'man'))) return result(never.code, text, never.word ? { word: never.word } : null);

  const also = alsoReadings(sp);
  if (hit) return result('accepted', text, { group: hit.group, line: hit.line, exact: text === hit.line });

  const free = notCounted(stored, also, typed, system);
  if (free) return result('not-counted', text, free);

  const slip = targetSlip(stored, typed, given, system);
  if (slip) return result(slip.code, text, { line: slip.line });

  const noDots = stripPeriods(text, typed.name);
  if (noDots !== text && noDots !== '') {
    const typed2 = readLine(noDots, system, asksRoot(sp));
    if (findAccepted(stored, typed2) || notCounted(stored, also, typed2, system) || targetSlip(stored, typed2, given, system)) return result('extra-period', text);
  }

  const typo = switchTypo(stored, typed, system);
  if (typo) return result('switch-typo', text, { line: typo.line });

  const name = typed.name;
  const lookup = name.toLowerCase();
  if (own(RUNS_ON, lookup) && RUNS_ON[lookup].indexOf(system) < 0) return result('wrong-command', text, { word: lookup, runsOn: RUNS_ON[lookup].slice() });

  const device = system === 'router' || system === 'switch';
  for (const s of stored) {
    const S = s.reading.toks;
    if (S[0].v !== name) continue;
    // On a device the second word names the command too, and one letter off it is still that word.
    if (!device || typed.toks.length === 1 || (S.length > 1 && (isPrefix(typed.toks[1].v, S[1].v) || isPrefix(S[1].v, typed.toks[1].v) || misspelledWord(typed.toks[1].v, S[1].v)))) return result('wrong-details', text);
  }

  const caseName = system === 'linux' ? name : lookup;   // Linux is case sensitive: IP is not ip
  if (ctx && ctx.toolWords && typeof ctx.toolWords.has === 'function' && ctx.toolWords.has(caseName)) return result('wrong-command', text, { word: caseName });
  if (knownOn(system, caseName) || (system === 'windows' && /^[a-z]:$/.test(lookup))) return result('not-in-tool', text, { word: typed.first });
  return result('not-recognized', text, { word: typed.first });
}

/**
 * What matchSpec needs to know about the rest of an exam: the first word of every stored line
 * (a command the tool asks elsewhere is Wrong command). Make it once, from the specs of all the
 * exam's commands: a caller that holds commands passes them through specFromItem first.
 */
export function buildContext(specs) {
  const toolWords = new Set();
  for (const spec of Array.isArray(specs) ? specs : []) {
    if (!spec) continue;
    for (const s of storedReadings(spec)) toolWords.add(s.reading.name.toLowerCase());
  }
  return { toolWords: toolWords };
}

/** A command from a pack as a spec: { system, groups, given, alsoWorks }. */
export function specFromItem(item) {
  const it = item || {};
  const groups = [];
  const lines = [];
  for (const group of Array.isArray(it.accept) ? it.accept : []) {
    const list = group && Array.isArray(group.lines) ? group.lines.filter(function (l) { return typeof l === 'string'; }) : [];
    groups.push(list);
    for (const line of list) lines.push(line);
  }
  return {
    system: it.system,
    groups: groups,
    given: givenTargets(it.task, lines, it.system),
    alsoWorks: Array.isArray(it.alsoWorks) ? it.alsoWorks.filter(function (l) { return typeof l === 'string'; }) : [],
  };
}

/** The page's call: matchSpec(specFromItem(item), raw, ctx). */
export function matchLine(item, raw, ctx) {
  return matchSpec(specFromItem(item), raw, ctx);
}

/**
 * The words for a result: { label, tag }. The label is the table's, and Not recognized and a
 * command's Help add a colon and the word, cut at 20 characters (Not recognized: ipconfg, Help:
 * ipconfig). The tag is empty except for another system's command: ifconfig: Linux, or show:
 * Router, Switch.
 */
export function wordsFor(res) {
  if (!res || typeof res.code !== 'string' || !own(VERDICTS, res.code)) return { label: '', tag: '' };
  let label = VERDICTS[res.code].label;
  if ((res.code === 'not-recognized' || res.code === 'help-command') && typeof res.word === 'string' && res.word !== '') label += ': ' + res.word.substring(0, 20);
  let tag = '';
  if (res.code === 'wrong-command' && Array.isArray(res.runsOn) && res.runsOn.length) {
    tag = res.word + ': ' + res.runsOn.map(function (s) { return systemName(s); }).join(', ');
  }
  return { label: label, tag: tag };
}

/**
 * The content check's proof of plain form for a stored line or an alsoWorks line. Returns a list
 * of problems, each to follow the line in a sentence; an empty list means the line is fine.
 */
export function plainFormProblems(line, system) {
  if (typeof line !== 'string' || line === '') return ['is empty'];
  const problems = [];
  if (/[^\x20-\x7E]/.test(line)) problems.push('has a character outside plain keyboard text');
  if (cleanLine(line, system) !== line) problems.push('is not trimmed to single spaces, or starts with the prompt');
  if (line.length > 36) problems.push('is longer than 36 characters');
  const first = line.split(' ')[0];
  // A path, a drive, a share, or a user name keeps its case. The command and its switches do not.
  const cased = system === 'windows' && isPathTool(readLine(line, system).name)
    ? line.split(' ').filter(function (w, i) { return i === 0 || w.charAt(0) === '/'; }).join(' ') : line;
  if (system !== 'linux' && cased !== cased.toLowerCase()) problems.push('must be lower case on Windows and on devices');
  if (/\.exe$/i.test(first)) problems.push('must not end the command name with .exe');
  if (first.indexOf('/') > 0) problems.push('needs a space before the slash');
  // A command's own help (whoami /?) and a leading sudo are stored only when they are what the task asks.
  const never = neverCounted(line, system);
  if (never && never.code !== 'help-command' && !(system === 'linux' && first === 'man')) problems.push('is a line the tool never counts');
  if (stripPeriods(line, readLine(line, system).name) !== line) problems.push('has a word that ends with a period');
  if (!knownOn(system, first)) problems.push('does not start with a command of this system');   // exact spelling: stored lines are already lower case where case does not matter
  if ((system === 'router' || system === 'switch') && readLine(line, system).key !== line) problems.push('must use full words');
  return problems;
}

/**
 * True when the text's first word, exactly as written in lower case, is a command the matcher
 * knows on any system. A capital first letter means it is not a command line. The content check
 * uses it on a question's choices.
 */
export function isCommandLine(text) {
  if (typeof text !== 'string') return false;
  const first = text.trim().split(/\s+/)[0];
  if (!first) return false;
  for (const system of SYSTEMS) if (knownOn(system, first)) return true;
  return false;
}
