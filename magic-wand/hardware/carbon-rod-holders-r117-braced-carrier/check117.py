"""Retest the revised carrier and paddle through the installed assembly."""
from design117 import OUT
import check115

if __name__ == '__main__':
    check115.OUT = OUT
    check115.NEW = OUT/'assembly-guide.json'
    check115.run()
