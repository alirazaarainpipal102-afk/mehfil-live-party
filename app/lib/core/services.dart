import 'dart:async';
import 'dart:io';
import 'dart:math';

import 'package:cloud_functions/cloud_functions.dart';
import 'package:firebase_auth/firebase_auth.dart' as fb;
import 'package:firebase_storage/firebase_storage.dart';
import 'package:google_sign_in/google_sign_in.dart';
import 'package:image_picker/image_picker.dart';

import 'env.dart';
import 'models.dart';

/// Error shown to people. [code] follows Cloud Functions / Firebase codes.
class AppError implements Exception {
  const AppError(this.code, this.message);
  final String code;
  final String message;
  @override
  String toString() => message;
}

/// Random id that makes a money operation safe to retry.
String newRequestId() {
  final r = Random.secure();
  return List.generate(32, (_) => r.nextInt(16).toRadixString(16)).join();
}

/// Trusted server operations.
abstract class Backend {
  Future<Json> call(String name, [Json data = const {}]);
}

class FirebaseBackend implements Backend {
  FirebaseBackend(this._fn);
  final FirebaseFunctions _fn;
  @override
  Future<Json> call(String name, [Json data = const {}]) async {
    try {
      final r = await _fn
          .httpsCallable(name, options: HttpsCallableOptions(timeout: const Duration(seconds: 30)))
          .call<Object?>(data);
      return r.data is Map ? Map<String, dynamic>.from(r.data! as Map) : {};
    } on FirebaseFunctionsException catch (e) {
      throw AppError(e.code, e.message ?? 'Something went wrong');
    }
  }
}

/// Sign-in operations.
abstract class AuthService {
  String? get uid;
  Stream<String?> changes();
  Future<void> sendCode(String phone, {required void Function(String verificationId) onSent, required void Function(AppError) onError});
  Future<void> confirmCode(String verificationId, String code);
  Future<void> google();
  Future<void> refreshClaims();
  Future<void> signOut();
}

class FirebaseAuthService implements AuthService {
  final _auth = fb.FirebaseAuth.instance;
  bool _googleReady = false;

  @override
  String? get uid => _auth.currentUser?.uid;
  @override
  Stream<String?> changes() => _auth.authStateChanges().map((u) => u?.uid);

  static AppError _wrap(fb.FirebaseAuthException e) => AppError(e.code, e.message ?? 'Sign-in failed');

  @override
  Future<void> sendCode(String phone, {required onSent, required onError}) => _auth.verifyPhoneNumber(
    phoneNumber: phone,
    timeout: const Duration(seconds: 60),
    verificationCompleted: (c) async {
      try {
        await _auth.signInWithCredential(c);
      } on fb.FirebaseAuthException catch (e) {
        onError(_wrap(e));
      }
    },
    verificationFailed: (e) => onError(_wrap(e)),
    codeSent: (id, _) => onSent(id),
    codeAutoRetrievalTimeout: (_) {},
  );

  @override
  Future<void> confirmCode(String verificationId, String code) async {
    try {
      await _auth.signInWithCredential(fb.PhoneAuthProvider.credential(verificationId: verificationId, smsCode: code));
    } on fb.FirebaseAuthException catch (e) {
      throw _wrap(e);
    }
  }

  @override
  Future<void> google() async {
    try {
      if (!_googleReady) {
        await GoogleSignIn.instance.initialize(serverClientId: Env.googleClientId.isEmpty ? null : Env.googleClientId);
        _googleReady = true;
      }
      final account = await GoogleSignIn.instance.authenticate();
      await _auth.signInWithCredential(fb.GoogleAuthProvider.credential(idToken: account.authentication.idToken));
    } on GoogleSignInException catch (e) {
      if (e.code == GoogleSignInExceptionCode.canceled) return;
      throw AppError(e.code.name, e.description ?? 'Google sign-in failed');
    } on fb.FirebaseAuthException catch (e) {
      throw _wrap(e);
    }
  }

  @override
  Future<void> refreshClaims() async => _auth.currentUser?.getIdToken(true);
  @override
  Future<void> signOut() async {
    if (_googleReady) await GoogleSignIn.instance.signOut();
    await _auth.signOut();
  }
}

/// File uploads. Paths and limits are enforced again by storage.rules.
abstract class Uploader {
  Future<String> upload(String folder, File file, String contentType);
}

class FirebaseUploader implements Uploader {
  @override
  Future<String> upload(String folder, File file, String contentType) async {
    final ext = switch (contentType) { 'image/png' => 'png', 'audio/mp4' => 'm4a', _ => 'jpg' };
    try {
      final ref = FirebaseStorage.instance.ref('$folder/${newRequestId()}.$ext');
      await ref.putFile(file, SettableMetadata(contentType: contentType));
      return await ref.getDownloadURL();
    } on fb.FirebaseException catch (e) {
      throw AppError(e.code, e.message ?? 'Upload failed');
    }
  }
}

/// Picks a photo, already resized so uploads stay small on slow networks.
Future<File?> pickPhoto({double max = 1280}) async {
  final x = await ImagePicker().pickImage(source: ImageSource.gallery, maxWidth: max, maxHeight: max, imageQuality: 82);
  return x == null ? null : File(x.path);
}
