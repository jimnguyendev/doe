// pkg/ui makes the standard menus; these are added beside them.
#import <Cocoa/Cocoa.h>
#include <unistd.h>

@interface DoeMenus : NSObject <NSMenuItemValidation>
@end

static DoeMenus *g_target;
static NSMutableArray<NSMenuItem *> *g_added;
static NSMapTable<NSMenuItem *, NSString *> *g_english;
static NSString *g_on = @"";
static uint8_t g_chosen[64];
static unsigned g_head, g_tail;
static int g_fd = -1;

@implementation DoeMenus
- (void)choose:(NSMenuItem *)item {
    if (g_head - g_tail == sizeof g_chosen) return;
    g_chosen[g_head++ % sizeof g_chosen] = (uint8_t)item.tag;
    uint8_t one = 1;
    if (g_fd >= 0) (void)!write(g_fd, &one, 1);
}
- (BOOL)validateMenuItem:(NSMenuItem *)item {
    NSUInteger i = (NSUInteger)item.tag;
    return i < g_on.length && [g_on characterAtIndex:i] == '1';
}
@end

static NSString *text_of(const uint8_t *at, size_t n) {
    return [[NSString alloc] initWithBytes:at length:n encoding:NSUTF8StringEncoding] ?: @"";
}

static NSString *english_of(NSMenuItem *item) {
    NSString *was = [g_english objectForKey:item];
    // An item made without a title calls itself "NSMenuItem"; its menu knows better.
    return was ? was : (item.submenu ? item.submenu.title : item.title);
}

static NSMenuItem *top_named(NSMenu *bar, NSString *english) {
    for (NSMenuItem *top in bar.itemArray)
        if ([english_of(top) isEqualToString:english]) return top;
    return nil;
}

static void call(NSMenuItem *item, NSString *title) {
    if (![g_english objectForKey:item]) [g_english setObject:english_of(item) forKey:item];
    item.title = title;
    if (item.submenu) item.submenu.title = title;
}

static void translate(NSMenu *menu, NSString *english, NSString *title) {
    for (NSMenuItem *item in menu.itemArray) {
        if ([g_added containsObject:item]) continue;
        if ([english_of(item) isEqualToString:english]) call(item, title);
        if (item.submenu) translate(item.submenu, english, title);
    }
}

void doe_art_menu(const uint8_t *spec, size_t n, int fd) {
    @autoreleasepool {
        NSMenu *bar = NSApp.mainMenu;
        if (!bar) return;
        g_fd = fd;
        if (!g_target) {
            g_target = [DoeMenus new];
            g_added = [NSMutableArray new];
            g_english = [NSMapTable strongToStrongObjectsMapTable];
        }
        for (NSMenuItem *item in g_added) [item.menu removeItem:item];
        [g_added removeAllObjects];
        NSMenu *into = nil;
        NSInteger at = 0, place = 0;
        for (NSString *line in [text_of(spec, n) componentsSeparatedByString:@"\n"]) {
            NSArray<NSString *> *part = [line componentsSeparatedByString:@"\t"];
            if ([part[0] isEqualToString:@"T"] && part.count == 3) {
                translate(bar, part[1], part[2]);
            } else if ([part[0] isEqualToString:@"M"] && part.count == 3) {
                // The first menu carries the name of the app and keeps it.
                NSMenuItem *top = part[1].length == 0 ? bar.itemArray.firstObject : top_named(bar, part[1]);
                if (!top) {
                    top = [NSMenuItem new];
                    top.submenu = [[NSMenu alloc] initWithTitle:part[2]];
                    top.title = part[2];
                    [bar insertItem:top atIndex:MIN(place, bar.numberOfItems)];
                    [g_added addObject:top];
                } else if (part[1].length) {
                    call(top, part[2]);
                }
                into = top.submenu;
                at = 0;
                place = [bar indexOfItem:top] + 1;
                if ([part[1] isEqualToString:@"Help"]) NSApp.helpMenu = into;
            } else if (into && [part[0] isEqualToString:@"-"]) {
                NSMenuItem *gap = [NSMenuItem separatorItem];
                [into insertItem:gap atIndex:at++];
                [g_added addObject:gap];
            } else if (into && [part[0] isEqualToString:@"I"] && part.count == 5) {
                NSMenuItem *item = [[NSMenuItem alloc] initWithTitle:part[2] action:@selector(choose:) keyEquivalent:part[3]];
                NSInteger mods = part[4].integerValue;
                item.keyEquivalentModifierMask = (mods & 1 ? NSEventModifierFlagCommand : 0) | (mods & 2 ? NSEventModifierFlagShift : 0)
                    | (mods & 4 ? NSEventModifierFlagOption : 0) | (mods & 8 ? NSEventModifierFlagControl : 0);
                item.target = g_target;
                item.tag = part[1].integerValue;
                [into insertItem:item atIndex:at++];
                [g_added addObject:item];
            }
        }
        // The standard Close item takes ⌘W, which is for a tab here.
        for (NSMenuItem *top in bar.itemArray)
            for (NSMenuItem *item in top.submenu.itemArray)
                if (item.action == @selector(performClose:)) { item.keyEquivalent = @"w"; item.keyEquivalentModifierMask = NSEventModifierFlagCommand | NSEventModifierFlagShift; }
    }
}

void doe_art_menu_on(const uint8_t *on, size_t n) {
    @autoreleasepool { g_on = text_of(on, n); }
}

int32_t doe_art_menu_next(void) {
    return g_tail == g_head ? -1 : g_chosen[g_tail++ % sizeof g_chosen];
}

// 直, 骨 and 令 are one code point and several shapes. CoreText takes the shape of the first of these
// languages that has one, and looks at the list once, before it draws the first text.
void doe_art_han(const uint8_t *language, size_t n) {
    @autoreleasepool {
        NSString *first = text_of(language, n);
        NSArray<NSString *> *had = NSLocale.preferredLanguages;
        if ([had.firstObject hasPrefix:first]) return;
        NSUserDefaults *all = NSUserDefaults.standardUserDefaults;
        NSMutableDictionary *given = [[all volatileDomainForName:NSArgumentDomain] mutableCopy] ?: [NSMutableDictionary new];
        given[@"AppleLanguages"] = [@[first] arrayByAddingObjectsFromArray:had];
        [all setVolatileDomain:given forName:NSArgumentDomain];
    }
}

uint64_t doe_art_fonts(uint8_t fixed, uint8_t *out, size_t room) {
    @autoreleasepool {
        NSFontManager *all = NSFontManager.sharedFontManager;
        NSMutableArray<NSString *> *names = [NSMutableArray new];
        for (NSString *family in all.availableFontFamilies) {
            if ([family hasPrefix:@"."]) continue;
            NSFont *font = [all fontWithFamily:family traits:0 weight:5 size:12];
            if (!font || (font.fontDescriptor.symbolicTraits & NSFontDescriptorTraitMonoSpace ? 1 : 0) < fixed) continue;
            // Symbols and scripts without Latin letters would leave the window without words.
            if (![font.coveredCharacterSet characterIsMember:'a']) continue;
            [names addObject:family];
        }
        NSData *text = [[names componentsJoinedByString:@"\n"] dataUsingEncoding:NSUTF8StringEncoding];
        size_t n = MIN(text.length, room);
        memcpy(out, text.bytes, n);
        return n;
    }
}
