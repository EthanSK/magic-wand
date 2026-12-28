// Ethan wants to solder in any order. Physical D numbers live on this Wand,
// never in the Mac's legacy key file. Shared by the sketch and host-side tests.
#pragma once
#include <stdint.h>
#include <string.h>

struct WandWiring {
  enum Role : uint8_t { Mouse, Touch, Left, Right, UpperLeft, UpperRight, Count };
  static constexpr uint8_t none = 255;
  uint8_t pins[Count] = {none,none,none,none,none,none};
  static uint8_t decode(char c) { return c=='a' ? 10 : c>='0' && c<='9' ? uint8_t(c-'0') : none; }
  static char digit(uint8_t p) { return p==none ? '-' : p==10 ? 'a' : char('0'+p); }
  bool configured() const { return pins[Mouse]!=none; }
  bool parse(const char *s, size_t n) {
    if (n!=Count) return false;
    WandWiring next;
    unsigned used=0;
    for (unsigned i=0;i<Count;i++) {
      if (i>=UpperLeft && s[i]=='-') continue;
      uint8_t p=decode(s[i]);
      if (p==none || (used & (1u<<p))) return false;
      used |= 1u<<p;
      next.pins[i]=p;
    }
    *this=next; return true;
  }
  void encode(char *s) const {
    for (unsigned i=0;i<Count;i++) s[i]=digit(pins[i]);
    s[Count]=0;
  }
  bool wakes(uint8_t pin) const {
    for(unsigned i=0;i<Count;i++) if (pin!=none && i!=Touch && pins[i]==pin) return true;
    return false;
  }
  bool released(uint16_t levels) const {
    if(!configured()) return false;
    for(unsigned i=0;i<Count;i++) {
      const uint8_t p=pins[i];
      if(p!=none && bool(levels & (1u<<p)) != (i>=Left)) return false;
    }
    return true;
  }
};
