import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_svg/flutter_svg.dart';
import 'package:material_ui/material_ui.dart';

import '../../core/api.dart';
import '../../core/providers.dart';
import '../../core/theme.dart';
import '../../core/widgets.dart';

class Logo extends StatelessWidget {
  const Logo({super.key, this.size = 96, this.words = true});
  final double size;
  final bool words;
  @override
  Widget build(BuildContext context) => Column(mainAxisSize: MainAxisSize.min, children: [
    SvgPicture.asset('assets/brand/logo.svg', width: size, height: size, semanticsLabel: 'Mehfil Live Party'),
    if (words) ...[
      const SizedBox(height: 10),
      ShaderMask(
        shaderCallback: C.goldGradient.createShader,
        child: const Text('Mehfil Live Party', style: TextStyle(fontFamily: 'Poppins', fontSize: 26, fontWeight: FontWeight.w700, color: Colors.white)),
      ),
      const Text('محفل', textDirection: TextDirection.rtl, style: TextStyle(fontFamily: 'Nastaliq', fontSize: 24, height: 2, color: C.violet)),
    ],
  ]);
}

/// "0300 1234567", "923001234567" and "+923001234567" all become "+923001234567".
String? normalizePhone(String raw) {
  var p = raw.replaceAll(RegExp(r'[\s()-]'), '');
  if (RegExp(r'^03\d{9}$').hasMatch(p)) p = '+92${p.substring(1)}';
  if (RegExp(r'^923\d{9}$').hasMatch(p)) p = '+$p';
  if (p.startsWith('00')) p = '+${p.substring(2)}';
  return RegExp(r'^\+[1-9]\d{8,14}$').hasMatch(p) ? p : null;
}

class LoginScreen extends ConsumerStatefulWidget {
  const LoginScreen({super.key});
  @override
  ConsumerState<LoginScreen> createState() => _LoginState();
}

class _LoginState extends ConsumerState<LoginScreen> {
  final _phone = TextEditingController(), _code = TextEditingController();
  String? _verification;
  bool _agreed = false;

  @override
  void dispose() {
    _phone.dispose();
    _code.dispose();
    super.dispose();
  }

  Future<void> _send() async {
    final p = normalizePhone(_phone.text);
    if (p == null) return toast(context, context.t.invalidPhone);
    await run(context, () => ref.read(authProvider).sendCode(
      p,
      onSent: (id) => mounted ? setState(() => _verification = id) : null,
      onError: (e) => mounted ? toast(context, friendly(context, e)) : null,
    ));
  }

  @override
  Widget build(BuildContext context) {
    final t = context.t, auth = ref.read(authProvider), locale = ref.watch(localeProvider), offered = ref.watch(signInMethodsProvider);
    final methods = offered.value ?? (phone: false, google: false);
    return MehfilPage(
      body: Center(
        child: SingleChildScrollView(
          padding: const EdgeInsets.all(24),
          child: ConstrainedBox(
            constraints: const BoxConstraints(maxWidth: 420),
            child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
              Align(
                alignment: AlignmentDirectional.centerEnd,
                child: TextButton(onPressed: () => ref.read(localeProvider.notifier).set(locale.languageCode == 'ur' ? 'en' : 'ur'), child: Text(locale.languageCode == 'ur' ? 'English' : 'اردو')),
              ),
              const Logo(size: 116),
              const SizedBox(height: 4),
              Text(t.tagline, textAlign: TextAlign.center, style: const TextStyle(color: C.muted)),
              const SizedBox(height: 28),
              if (!offered.hasValue) ...[
                if (offered.hasError) ...[Text(friendly(context, offered.error!), textAlign: TextAlign.center), TextButton(onPressed: () => ref.invalidate(signInMethodsProvider), child: Text(t.retry))]
                else ...[const Center(child: CircularProgressIndicator()), const SizedBox(height: 12), Text(t.connecting, textAlign: TextAlign.center, style: const TextStyle(color: C.muted))],
              ] else if (!methods.phone && !methods.google) Text(t.noSignIn, textAlign: TextAlign.center),
              if (methods.phone && _verification == null) ...[
                TextField(
                  controller: _phone, keyboardType: TextInputType.phone, textDirection: TextDirection.ltr, autofillHints: const [AutofillHints.telephoneNumber],
                  decoration: InputDecoration(hintText: '0300 1234567', labelText: t.phoneNumber, prefixIcon: const Icon(Icons.phone_iphone)),
                ),
                const SizedBox(height: 14),
                BusyButton(label: t.sendCode, onPressed: _agreed ? _send : null),
              ] else if (methods.phone) ...[
                Text(t.codeSentTo(_phone.text), textAlign: TextAlign.center),
                const SizedBox(height: 12),
                TextField(
                  controller: _code, keyboardType: TextInputType.number, maxLength: 6, textAlign: TextAlign.center, textDirection: TextDirection.ltr,
                  autofillHints: const [AutofillHints.oneTimeCode], style: const TextStyle(fontSize: 24, letterSpacing: 8),
                  decoration: const InputDecoration(counterText: ''),
                ),
                const SizedBox(height: 14),
                BusyButton(label: t.verify, onPressed: () => run(context, () => auth.confirmCode(_verification!, _code.text.trim()))),
                TextButton(onPressed: () => setState(() => _verification = null), child: Text(t.changeNumber)),
              ],
              const SizedBox(height: 14),
              if (methods.google) BusyButton(label: t.googleSignIn, icon: Icons.account_circle_outlined, outlined: true, onPressed: _agreed ? () => run(context, auth.google) : null),
              const SizedBox(height: 14),
              if (methods.phone || methods.google) CheckboxListTile(
                value: _agreed, onChanged: (v) => setState(() => _agreed = v ?? false), controlAffinity: ListTileControlAffinity.leading, contentPadding: EdgeInsets.zero,
                title: Text(t.agreeTerms, style: const TextStyle(fontSize: 12.5, color: C.muted)),
              ),
            ]),
          ),
        ),
      ),
    );
  }
}

