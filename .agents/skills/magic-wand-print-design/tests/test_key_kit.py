"""Regression checks using real archived and corrected plates, no printer. GPT-6.3 Astra."""
import json
from pathlib import Path
import sys
from tempfile import TemporaryDirectory
import unittest
from xml.etree import ElementTree as ET
from zipfile import ZipFile

sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'scripts'))
import key_kit as kit


def release(number):
    """Pair the archived slice and its guide without moving files. GPT-6.3 Astra."""
    [out]=kit.CATALOG.parents[2].glob(f'carbon-rod-holders-r{number}-*/exports')
    [plate]=(out/'plate').glob('*-print-only.3mf')
    return out/'assembly-guide.json',plate


class KeyKitTests(unittest.TestCase):
    """Never silently reuse mouse-switch plugs. GPT-6.3 Astra."""

    @classmethod
    def setUpClass(cls):
        cls.old,cls.partial=release(137)
        cls.new,cls.full=release(139)
        cls.corrected=kit.check(cls.new,[cls.full],scope=kit.ARCHIVED_WAND)

    def test_actual_short_plate(self):
        with self.assertRaises(ValueError) as error:
            kit.check(self.old,[self.partial],scope='keys')
        for name in kit.LOCATORS.values():
            self.assertIn(name,str(error.exception))
        self.assertEqual(len(kit.LOCATORS),2)

    def test_only_named_parts_on_explicit_request(self):
        # The old plate remains a valid explicit partial, never the default.
        names=[n for n in kit.plan(self.old,scope='keys') if n not in kit.LOCATORS.values()]
        self.assertEqual(len(names),8)
        self.assertEqual(kit.check(self.old,[self.partial],only=names)['scope'],'partial')
        for wrong in ([],['bad'],names+[names[0]]):
            with self.assertRaises(ValueError):
                kit.plan(self.old,only=wrong)

    def test_real_corrected_plate(self):
        receipt=self.corrected
        self.assertEqual(receipt,json.loads((self.full.parent/'kit.json').read_text()))
        self.assertEqual(len(kit.plan(self.new,scope='keys')),10)
        self.assertEqual(len(receipt['requested']),15)
        self.assertEqual(len(receipt['plates']),1)
        plate=receipt['plates'][0]
        by_name={obj:plate['wall_layers'][i] for i,obj in plate['objects'].items()}
        self.assertEqual(by_name['OP1_Connector_End_Post'],35)
        self.assertEqual(by_name['OP1_Rounded_End_Post'],38)
        self.assertEqual(by_name['Hinge_Pin'],13)
        self.assertNotIn('Lift_Stop_Bar',by_name)

    def test_selected_archive_is_the_checked_one(self):
        verified=self.full.parent/'kit.json'
        self.assertEqual(kit.check(self.new,[self.full],scope=kit.ARCHIVED_WAND,receipt=verified),self.corrected)
        with TemporaryDirectory() as d:
            # Same filename, object list and extrusion paths. Even changes
            # outside the G-code still invalidate the checked package.
            other=Path(d)/self.full.name
            other.write_bytes(self.full.read_bytes())
            with ZipFile(other,'a') as z:
                z.comment=b'changed'
            with self.assertRaisesRegex(ValueError,'checked kit receipt'):
                kit.check(self.new,[other],scope=kit.ARCHIVED_WAND,receipt=verified)

    def test_incomplete_wand_guide(self):
        data=json.loads(self.new.read_text())
        with TemporaryDirectory() as d:
            guide=Path(d)/'g.json'
            for kind in ('xiao','cable'):
                parts=data['print_components'][kind]
                for name in list(parts):
                    parts.remove(name)
                    guide.write_text(json.dumps(data))
                    self.assertEqual(kit.plan(guide,scope='keys'),kit.plan(self.new,scope='keys'))
                    with self.assertRaises(ValueError,msg=name):
                        kit.plan(guide)
                    parts.append(name)

    def test_frozen_receipts(self):
        # Reproduce the two pre-spare releases without making their old
        # quantities or wraparound brim available as a new kit default.
        for number,folder in ((139,'plate'),(139,'supported'),(141,'plate')):
            guide,_=release(number)
            output=guide.parent/folder
            [archived]=output.glob('*-print-only.3mf')
            with self.subTest(number=number,folder=folder):
                kit.check(guide,[archived],scope=kit.ARCHIVED_WAND,receipt=output/'kit.json')
        with self.assertRaisesRegex(ValueError,'cleanup.*Brim'):
            kit.check(guide,[archived])

    def test_xiao_spares_by_scope(self):
        guide,old=release(141)
        fitted=json.loads(guide.read_bytes())['print_components']['xiao']
        spares=['XIAO_Keeper_Lock_Peg_Spare','XIAO_Second_Lock_Peg_Spare']
        self.assertEqual(kit.plan(guide,scope='xiao'),fitted+spares)
        original=json.loads((old.parent/'kit.json').read_bytes())['requested']
        self.assertEqual(kit.plan(guide),original+spares)
        self.assertEqual(kit.plan(guide,scope='keys'),original[:10])
        self.assertEqual(kit.plan(guide,only=[fitted[0]]),[fitted[0]])
        self.assertEqual(kit.plan(guide,only=[fitted[-1]]),[fitted[-1]])
        for wrong in ([],spares[:1],spares[1:],spares[:1]*2,spares+[spares[0]]):
            with self.assertRaises(ValueError):
                kit.same(kit.plan(guide),original+wrong)

    def test_xiao_roles_and_labels(self):
        guide,_=release(141)
        with TemporaryDirectory() as d:
            altered=Path(d)/'mock.json'
            for case in ('missing','repeated','unmapped'):
                doc=json.loads(guide.read_bytes())
                names=doc['print_components']['xiao']
                if case=='missing':
                    names.pop()
                elif case=='repeated':
                    names[-1]=names[-2]
                else:
                    doc['modules']['xiao']['actors']['lock_left'].pop('file')
                altered.write_text(json.dumps(doc))
                for scope in ('wand','xiao'):
                    with self.assertRaises(ValueError):
                        kit.plan(altered,scope=scope)

    def test_real_plug_plates(self):
        [guide]=kit.CATALOG.parents[2].glob('carbon-rod-holders-r142-*/exports/assembly-guide.json')
        for scope,size in (('xiao',6),('wand',17)):
            base=kit.CATALOG.parents[1]/'print-kits'/'exports'/scope
            [plate]=base.glob('*-print-only.3mf')
            receipt=kit.check(guide,[plate],scope=scope,receipt=base/'kit.json')
            self.assertEqual(len(receipt['requested']),size)
            [stored]=receipt['plates']
            pegs=[stored['wall_layers'][i] for i,name in stored['objects'].items() if 'Lock_Peg' in name]
            self.assertEqual(pegs,[12]*4)
            name='R142_Rod_End'
            self.assertNotIn(name,receipt['requested'])
            self.assertEqual(kit.plan(guide,scope=scope,extras=[name]),receipt['requested']+[name])

    def test_plug_layers_and_cleanup(self):
        guide,_=release(141)
        names=kit.plan(guide,scope='xiao')
        with TemporaryDirectory() as d:
            temp=Path(d)/'bad.3mf'
            def check(removed=None,feature='Outer wall'):
                body=['M83']
                plate=ET.Element('plate')
                for i,name in enumerate(names):
                    ET.SubElement(plate,'object',name=name,identify_id=str(i),skipped='false')
                for layer in range(3):
                    body.append('; CHANGE_LAYER')
                    for i,name in enumerate(names):
                        if layer==2 and name==removed:
                            continue
                        role=feature if i==len(names)-1 and not layer else 'Outer wall'
                        body.extend([f'; OBJECT_ID: {i}',f'; start printing object, unique label id: {i}',
                                     f'; FEATURE: {role}','G1 X2 Y3 E0.15',f'; stop printing object, unique label id: {i}'])
                with ZipFile(temp,'w') as z:
                    z.writestr('Metadata/slice_info.config',b'<config>'+ET.tostring(plate)+b'</config>')
                    z.writestr('Metadata/plate_1.gcode','\n'.join(body))
                return kit.check(guide,[temp],scope='xiao')
            self.assertEqual(check()['requested'],names)
            for part in names[2:]:
                with self.assertRaisesRegex(ValueError,'printed height'):
                    check(removed=part)
            for role in ('Brim','Support interface','Raft'):
                with self.assertRaisesRegex(ValueError,'cleanup'):
                    check(feature=role)

    def test_counts_and_wrong_substitution(self):
        names=self.corrected['requested']
        for i,part in enumerate(names):
            missing=names[:i]+names[i+1:]
            with self.subTest(name=part):
                for bad in (missing,names+[part],missing+[missing[0]]):
                    with self.assertRaises(ValueError):
                        kit.same(names,bad)

    def test_incomplete_guide(self):
        data=json.loads(self.new.read_text())
        with TemporaryDirectory() as d:
            guide=Path(d)/'g.json'
            keys=data['print_components']['keys']
            for name in list(keys):
                keys.remove(name)
                guide.write_text(json.dumps(data))
                with self.assertRaises(ValueError,msg=name):
                    kit.plan(guide,scope='keys')
                keys.append(name)

    def test_end_plug_is_an_extra_once(self):
        name='R142_Rod_End'
        data=json.loads(self.new.read_text())
        trial=data['print_components']['grip'][0]
        with self.assertRaises(ValueError):
            kit.plan(self.new,extras=[name])
        with TemporaryDirectory() as d:
            guide=Path(d)/'guide.json'
            data['print_components']['plug']=[name]
            guide.write_text(json.dumps(data))
            expected=kit.plan(self.new)
            self.assertEqual(kit.plan(guide),expected)
            self.assertEqual(kit.plan(guide,extras=[name,trial]),expected+[name,trial])
            with self.assertRaises(ValueError):
                kit.plan(guide,extras=[name,name])
            with self.assertRaises(ValueError):
                kit.check(guide,[self.full],extras=[name])
            data['print_components']['plug']=[expected[0]]
            guide.write_text(json.dumps(data))
            with self.assertRaises(ValueError):
                kit.plan(guide,extras=[expected[0]])

    def test_both_complete_kits_and_rejected_subsets(self):
        guide, keyboard = release(145)
        _, keys = release(140)
        combined = dict(scope='keys+keyboard')
        pair = kit.plan(guide,scope='keys') + kit.plan(guide,scope='keyboard')
        self.assertEqual(kit.plan(guide,**combined),pair)
        self.assertEqual(kit.check(guide,[keys,keyboard],**combined)['requested'],pair)
        for files in ([keyboard],[keys],[keys,keyboard,keyboard]):
            with self.assertRaisesRegex(ValueError,'sliced kit'):
                kit.check(guide,files,**combined)
        for opts in (dict(only=['Keyboard_Mount']),dict(extras=['Wand_Ball'])):
            with self.assertRaises(ValueError):
                kit.plan(guide,**combined,**opts)
        self.assertEqual(kit.plan(guide,**combined,extras=['R142_Rod_End']),pair+['R142_Rod_End'])
        self.assertEqual(kit.plan(guide,**combined,extras=iter(['R142_Rod_End'])),pair+['R142_Rod_End'])

    def test_wire_clips_and_keyboard_on_one_actual_plate(self):
        guide, plate = release(146)
        checked = kit.check(guide,[plate],scope='keys+keyboard')
        self.assertEqual(checked,json.loads((plate.parent/'kit.json').read_text()))
        self.assertEqual(len(checked['plates']),1)
        parts = checked['requested']
        self.assertEqual(len(parts),12)
        for piece in [*kit.LOCATORS.values(), 'Keyboard_Mount','Wand_Ball']:
            self.assertEqual(parts.count(piece),1)
        self.assertNotIn('R142_Rod_End',parts)
        self.assertEqual(kit.plan(guide,scope='keyboard'),['Keyboard_Mount','Wand_Ball'])
        self.assertFalse(set(parts[-2:]).intersection(kit.plan(guide,scope='wand')))

    def test_keyboard_mount_is_its_own_kit(self):
        # The mount fits a Wand that already exists. It never joins or replaces
        # that Wand's own parts. — Claude Opus 5.6
        [guide]=kit.CATALOG.parents[2].glob('carbon-rod-holders-r144-*/exports/assembly-guide.json')
        parts=['Keyboard_Mount','Wand_Ball']
        self.assertEqual(kit.plan(guide,scope='keyboard'),parts)
        # Trying the ball on the tube first is an explicit partial.
        self.assertEqual(kit.plan(guide,scope='keyboard',only=['Wand_Ball']),['Wand_Ball'])
        for scope in ('wand','keys','xiao'):
            self.assertFalse(set(parts)&set(kit.plan(guide,scope=scope)))
        for wrong in (dict(extras=['R142_Rod_End']),dict(only=['Pin_Clip']),dict(only=['Wand_Ball']*2)):
            with self.assertRaises(ValueError,msg=wrong):
                kit.plan(guide,scope='keyboard',**wrong)
        with self.assertRaises(ValueError):
            kit.plan(guide,only=['Wand_Ball'])
        with self.assertRaisesRegex(ValueError,'keyboard mount'):
            kit.plan(self.new,scope='keyboard')
        with TemporaryDirectory() as d:
            altered=Path(d)/'guide.json'
            for case in ('missing','swapped','unmapped'):
                doc=json.loads(guide.read_bytes())
                if case=='missing':
                    doc['print_components']['keyboard'].pop()
                elif case=='swapped':
                    doc['print_components']['keyboard'].reverse()
                else:
                    doc['modules']['keyboard']['actors']['ball'].pop('file')
                altered.write_text(json.dumps(doc))
                with self.assertRaisesRegex(ValueError,'keyboard mount',msg=case):
                    kit.plan(altered,scope='keyboard')

    def test_grips_are_optional(self):
        trial=json.loads(self.new.read_text())['print_components']['grip'][0]
        self.assertNotIn(trial,kit.plan(self.new))
        self.assertEqual(kit.plan(self.new,extras=[trial]),kit.plan(self.new)+[trial])
        with self.assertRaises(ValueError):
            kit.plan(self.new,extras=['Pin_Clip'])

    def test_legacy_and_partial_guides(self):
        def guide(number):
            [path]=kit.CATALOG.parents[2].glob(f'carbon-rod-holders-r{number}-*/exports/assembly-guide.json')
            return path
        # The four-key build predates comparison sleeves. The R123 and
        # R130 exports only described the part requested at the time.
        self.assertEqual(len(kit.plan(guide(118),scope='keys')),11)
        for number,name in ((123,'Touch_Paddle'),(130,'DFR_Clip_Left')):
            self.assertEqual(kit.plan(guide(number),only=[name]),[name])
            with self.assertRaises(ValueError):
                kit.plan(guide(number),scope='keys')

    def test_no_plate_or_repeated_plate(self):
        for files in ([],[self.full,self.full]):
            with self.assertRaises(ValueError):
                kit.check(self.new,files)

    def test_no_wall_or_one_layer(self):
        def layer(k):
            return (f'; CHANGE_LAYER\n; OBJECT_ID: {k}\n; start printing object, unique label id: {k}\n'
                    f'; FEATURE: Outer wall\nG1 X0 Y2 E0.7\n; stop printing object, unique label id: {k}\n')
        raw='M83\n'+layer(1)*2
        ids={'1':'test'}
        self.assertEqual(kit.deposition(raw,ids),{'1':2})
        for bad in ('M83\n'+layer(1),raw.replace('E0.7','E0'),raw.replace('Outer wall','Brim'),
                    raw.replace('M83','M82'),raw.replace('OBJECT_ID: 1','OBJECT_ID: 2')):
            with self.assertRaises(ValueError):
                kit.deposition(bad,ids)

    def test_skipped_or_duplicate_id(self):
        xml='Metadata/slice_info.config'
        with ZipFile(self.full) as z:
            original=z.read(xml)
        with TemporaryDirectory() as d:
            plate=Path(d)/'candidate.3mf'
            for field in ('skipped','identify_id'):
                doc=ET.fromstring(original)
                obj=doc.findall('plate/object')
                obj[3].set(field,'true' if field=='skipped' else obj[4].get(field))
                with ZipFile(plate,'w') as z:
                    z.writestr(xml,ET.tostring(doc))
                    z.writestr('Metadata/plate_1.gcode','')
                with self.assertRaisesRegex(ValueError,'Invalid or skipped'):
                    kit.check(self.new,[plate])


if __name__=='__main__':
    unittest.main()
