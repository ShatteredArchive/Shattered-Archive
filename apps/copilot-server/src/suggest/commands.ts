/**
 * The words the Simulacrum accepts as a command: a mortal's rows of merc-mud `src/interp.c` `cmd_table` and the socials of `area/social.are`,
 * as of commit 00e88e6. Regenerate when the game gains a command: a missing one is refused as "not a command" (check.ts).
 */
export const GAME_COMMANDS: readonly string[] = [
  'north', 'east', 'south', 'west', 'up', 'down', 'ne', 'nw', 'se', 'sw', 'northeast', 'northwest', 'southeast', 'southwest', 'cast', 'auction', 'buy',
  'channels', 'exits', 'get', 'group', 'hit', 'inventory', 'kill', 'look', 'clan', 'music', 'order', 'practice', 'rest', 'sit', 'stand', 'tell', 'unlock',
  'wield', 'affects', 'areas', 'bug', 'changes', 'commands', 'compare', 'consider', 'count', 'credits', 'equipment', 'examine', 'help', 'idea', 'info', 'motd',
  'news', 'read', 'report', 'rules', 'scan', 'score', 'skills', 'socials', 'show', 'spells', 'story', 'time', 'typo', 'weather', 'who', 'whois', 'whoisic',
  'wizlist', 'worth', 'alia', 'alias', 'autolist', 'autoassist', 'autoexit', 'autogold', 'autoloot', 'autosac', 'autosplit', 'brief', 'combine', 'compact',
  'description', 'delet', 'delete', 'nofollow', 'noloot', 'nosummon', 'outfit', 'password', 'prompt', 'stance', 'scroll', 'title', 'unalias', 'wimpy', 'afk',
  'answer', 'deaf', 'emote', 'pmote', '.', 'gossip', ',', 'grats', 'gtell', ';', 'note', 'pose', 'question', 'quote', 'quiet', 'reply', 'replay', 'say',
  'speak', '\'', 'shout', 'unread', 'yell', 'brandish', 'close', 'drink', 'drop', 'eat', 'envenom', 'fill', 'give', 'heal', 'hold', 'list', 'lock', 'open',
  'pick', 'pour', 'put', 'quaff', 'recite', 'remove', 'sell', 'take', 'sacrifice', 'junk', 'tap', 'value', 'wear', 'zap', 'backstab', 'bash', 'bs', 'berserk',
  'dirt', 'disarm', 'flee', 'kick', 'murde', 'murder', 'rescue', 'trip', 'enter', 'follow', 'gain', 'go', 'groups', 'hide', 'play', 'qui', 'quit', 'recall',
  '/', 'rent', 'save', 'sleep', 'sneak', 'split', 'steal', 'train', 'visible', 'wake', 'where', 'ride', 'dismount', 'charge',
];

export const GAME_SOCIALS: readonly string[] = [
  'gack', 'kiss', 'bounce', 'smile', 'dance', 'cackle', 'laugh', 'giggle', 'shake', 'puke', 'growl', 'scream', 'comfort', 'sigh', 'sulk', 'hug', 'snuggle',
  'cuddle', 'nuzzle', 'cry', 'poke', 'accuse', 'grin', 'bow', 'applaud', 'blush', 'burp', 'chuckle', 'clap', 'cough', 'curtsey', 'fart', 'flip', 'fondle',
  'frown', 'gasp', 'glare', 'groan', 'grope', 'hiccup', 'lick', 'love', 'moan', 'nibble', 'pout', 'ruffle', 'shiver', 'shrug', 'sing', 'slap', 'smirk', 'snap',
  'sneeze', 'snicker', 'sniff', 'snore', 'squeeze', 'stare', 'strut', 'thank', 'twiddle', 'wave', 'whistle', 'wiggle', 'wink', 'yawn', 'snowball', 'french',
  'comb', 'massage', 'tickle', 'pat', 'curse', 'pray', 'beg', 'cringe', 'daydream', 'fume', 'grovel', 'hop', 'nudge', 'ponder', 'punch', 'snarl', 'spank',
  'hand', 'yodel', 'faint', 'pinch', 'stroke', 'apologize', 'caress', 'stagger', 'snort', 'slobber', 'blink', 'tease', 'knee', 'flirt', 'tip', 'lust',
  'flutter', 'bark', 'howl', 'babble', 'ramble', 'hush', 'threaten', 'roll', 'swoon', 'bird', 'eyebrow', 'serenade', 'grimace', 'boggle', 'beckon', 'wonder',
  'worry', 'drool', 'nod', 'purr', 'point', 'rub', 'bleed', 'highfive', 'propose', 'peer', 'worship', 'bearhug', 'innocent', 'collapse', 'stretch', 'spam',
  'boast', 'squirm', 'moo', 'moon', 'goose', 'wince', 'type', 'brb', 'mutter', 'rofl', 'sob', 'pant', 'whine', 'flex', 'embrace', 'duck', 'bonk', 'squeal',
  'tackle', 'spit', 'life', 'mosh', 'flinch', 'air', 'tweak', 'peck', 'explode', 'raspberry', 'flash', 'strip', 'undress', 'tongue', 'view', 'grumble', 'cheer',
  'plead', 'charge', 'criticize', 'run', 'judge', 'insane', 'cover', 'flare', 'head', 'pie', 'cower', 'noogie', 'yeehaw', 'pissed', 'passout', 'adjust',
  'scratch', 'meditate', 'bkiss', 'beer', 'bcatch', 'claw', 'rose', 'laces', 'tag', 'tank', 'starve', 'aargh', 'homework', 'puff', 'yae', 'lightbulb', 'voodoo',
  'ogg', 'confused', 'beam', 'bite', 'discodance', 'scuff', 'whap', 'lag', 'chortle', 'zerbert', 'twitch', 'leer', 'polite', 'mischievous', 'accept',
  'anticipate', 'shudder', 'powertrip', 'mull', 'wait', 'bat', 'sage', 'contemplate', 'agree', 'toast', 'conspire', 'support', 'pound', 'wrist', 'romeo',
  'camel', 'whip', 'cramp', 'make', 'sweep', 'buff', 'liver', 'wrestle', 'tie', 'tight', 'fatality', 'yowl', 'silly',
];

/** The game takes any leading part of a command or social name (`interp.c` `str_prefix`). */
export function isGameCommand(command: string): boolean {
  const verb = command.trim().toLowerCase().split(/\s+/)[0] ?? '';
  if (verb === '') return false;
  return GAME_COMMANDS.some((name) => name.startsWith(verb)) || GAME_SOCIALS.some((name) => name.startsWith(verb));
}
